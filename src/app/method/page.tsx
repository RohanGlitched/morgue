import Link from "next/link";
import type { Metadata } from "next";
import { loadOptional } from "@/ui/load";
import { getReport } from "@/server/data";
import { CAUSES, MECHANISMS, CONDITIONS, ORIGINS, RULES_VERSION, type CauseCode } from "@/core/causes";
import { INDICATORS, PRIOR, CAUSE_KEYS } from "@/core/rules/classify";
import { T } from "@/core/rules/features";
import { BAND_OF, colorVar } from "@/ui/causes";
import { Pending, Attribution, Card, CopyButton } from "@/ui";
import { d, int } from "@/ui/fmt";
import "../report/report.css";
import "./method.css";

export const revalidate = 3600;
export const metadata: Metadata = { title: "Method: how a cause of death is decided", description: "Rules, thresholds, indicators and the rule-score table behind every Morgue verdict, with the pre-registration record." };

const TOC = [["overview", "Overview"], ["cohort", "Cohort and death"], ["causes", "The seven causes"], ["mechanisms", "Mechanisms"], ["indicators", "Twelve indicators"], ["posterior", "From indicators to a verdict"], ["conditions", "Contributing conditions"], ["prereg", "Pre-registration"], ["changes", "Rules versions"], ["limits", "Limits"]];
const usdK = (n: number) => "$" + n.toLocaleString("en-US");

export default async function Method() {
  const [r, meta, preFile, head] = await Promise.all([getReport(), loadOptional("method.json"), loadOptional("preregistration.json"), loadOptional("prereg-head.json")]);
  const pre = preFile ?? meta?.preregistration ?? null;
  return (
    <div className="wrap">
      <header className="page-head">
        <span className="eyebrow">Method · rules v{RULES_VERSION}</span>
        <h1>How a cause of death is decided</h1>
        <p className="lede">Every verdict comes from the same twelve yes-or-no indicators, a published probability table and fixed thresholds. Nothing here is tuned per token, and every threshold on this page is read from the code that produced the dataset.</p>
      </header>
      <div className="layout-toc" style={{ marginTop: 28 }}>
        <nav className="toc" aria-label="On this page"><h2>On this page</h2>{TOC.map(([id, l]) => <a key={id} href={`#${id}`}>{l}</a>)}</nav>
        <div>
          <section className="rsec" id="overview">
            <h2>Overview</h2>
            <div className="steps" style={{ marginTop: 18 }}>
              <div><h3>Find the token</h3><p>Pools created on PumpSwap and Meteora DAMM v2 are listed day by day from Coingecko's onchain API. Only tokens where real money went in are kept.</p></div>
              <div><h3>Confirm it is dead</h3><p>Almost nothing left in the pool, and no real trading since. Side pools of living tokens do not count.</p></div>
              <div><h3>Read the evidence</h3><p>Twelve indicators from candles, liquidity events, top traders and trades. Each is met, not met, or not computable.</p></div>
              <div><h3>Score the causes</h3><p>The indicators give each cause a probability. If none is clear enough the verdict is undetermined, and we say so.</p></div>
            </div>
            <Attribution>All pool, price, liquidity and trader data</Attribution>
          </section>

          <section className="rsec" id="cohort">
            <h2>Cohort and what counts as dead</h2>
            <div className="prose">
              <p>{r ? <>The {r.preliminary ? "preliminary " : ""}cohort holds {int(r.n.admitted)} tokens whose pools were created {r.cohort.born[0]} to {r.cohort.born[1]} on {r.cohort.dexes.join(" and ")}, with a floor of {r.cohort.holderPrefilter} holders when listing.</> : "The cohort is read from the published dataset."} Only pools quoted in SOL, USDC or USDT are admitted, and a token must have seen at least {usdK(T.notableMoneyInUsd)} put in by its top wallets and reached {T.notableHoldersPeak} holders.</p>
            </div>
            <div className="tablewrap" tabIndex={0} role="region" aria-label="Table 1"><table className="t"><thead><tr><th>Rule</th><th className="n">Threshold</th></tr></thead><tbody>
              <tr><td>Dead: pool reserve at most</td><td className="n">{usdK(T.deadReserveUsd)}</td></tr>
              <tr><td>Dead: or reserve under {usdK(T.deadQuietReserveUsd)} with no real trading for</td><td className="n">{T.quietDays} days</td></tr>
              <tr><td>Collapse: price falls to this fraction of its peak</td><td className="n">{T.collapseFraction * 100}% (a 90% fall)</td></tr>
              <tr><td>Collapse counts only if the price never recovers past</td><td className="n">{T.recoveryCeiling * 100}% of the peak</td></tr>
              <tr><td>Results are held back for this long after death</td><td className="n">{T.holdMinHours} hours</td></tr>
            </tbody></table></div>
          </section>

          <section className="rsec" id="causes">
            <h2>The seven causes</h2>
            <p className="lead">Plain-English definitions. Cause names describe what the data shows. None is an accusation.</p>
            <div className="causegrid">
              {(["F", "S", "W1", "W2", "E", "P", "D", "U"] as const).map((c) => (
                <div className="cardlite" key={c} style={{ ["--cc" as string]: colorVar(BAND_OF[c].k) }}>
                  <h3><span className={"swatch" + (c === "U" ? " hollow" : "")} />{CAUSES[c].name}</h3>
                  <p>{CAUSES[c].plain}</p>
                </div>))}
            </div>
            <h3 style={{ margin: "32px 0 10px", fontSize: 20 }}>Where the token came from</h3>
            <div className="causegrid">
              {Object.values(ORIGINS).map((o) => <div className="cardlite" key={o.name}><h3>{o.name}</h3><p>{o.plain}</p></div>)}
            </div>
          </section>

          <section className="rsec" id="mechanisms">
            <h2>Mechanisms</h2>
            <p className="lead">Separate from the cause: how the collapse unfolded.</p>
            <div className="causegrid">
              {Object.values(MECHANISMS).map((m) => <div className="cardlite" key={m.name}><h3>{m.name}</h3><p>{m.plain}</p></div>)}
            </div>
            <p className="note">A fall of 90% within {T.suddenMin} minutes is sudden; within a day, rapid. Stampede, early-buyer and pre-held-supply verdicts need a sudden or rapid fall; fades need a slow one.</p>
          </section>

          <section className="rsec" id="indicators">
            <h2>Twelve indicators and the probability table</h2>
            <p className="lead">Each cell is the chance the indicator is met if that cause is the true one. They are set by hand from spot checks on real tokens and tested on the held-out set. The table is the model: nothing else is hidden.</p>
            <div className="tablewrap" tabIndex={0} role="region" aria-label="Table 2"><table className="t cpt"><thead><tr><th>Indicator</th>{CAUSE_KEYS.map((c) => <th key={c} className="n" title={CAUSES[c].name}>{c}</th>)}</tr></thead>
              <tbody>
                {INDICATORS.map((i) => <tr key={i.id}><td><b>{i.id.replace("i", "")}.</b> {i.label}<div className="faint small">{i.source}</div></td>{CAUSE_KEYS.map((c) => <td key={c} className="n"><span className="cell" style={{ ["--a" as string]: i.p[c as CauseCode] }}>{i.p[c as CauseCode].toFixed(2)}</span></td>)}</tr>)}
                <tr><td><b>Prior</b><div className="faint small">chance of each cause before any evidence</div></td>{CAUSE_KEYS.map((c) => <td key={c} className="n">{PRIOR[c as CauseCode].toFixed(2)}</td>)}</tr>
              </tbody></table></div>
            <p className="note">W1 liquidity removed by the developer or first provider, W2 by another wallet, P pre-held supply, D developer selling, E early buyers, S stampede, F faded.</p>
          </section>

          <section className="rsec" id="posterior">
            <h2>From indicators to a verdict</h2>
            <div className="prose">
              <p>The probability of each cause is its prior multiplied by the table entries for every indicator that is met (or not met), then rescaled to add up to one. Each cause also has a defining indicator that must be computable, otherwise it cannot be called.</p>
              <ul>
                <li><b>Probable:</b> the top cause reaches 60% or more.</li>
                <li><b>Possible:</b> the top cause is between 40% and 60%; the case page lists the top two.</li>
                <li><b>Undetermined:</b> the evidence does not point clearly to one cause. It is shown, counted and charted, never forced.</li>
              </ul>
              <p>Population shares are the sum of every token's probabilities, not a count of top picks, with a 95% interval from a seeded bootstrap over tokens (2,000 resamples). Interval widths therefore reflect only sampling noise in the cohort, not model error; the <Link className="u" href="/validation">validation page</Link> tests the model against a hand-read gold set.</p>
            </div>
            <div className="tablewrap" tabIndex={0} role="region" aria-label="Table 3"><table className="t"><thead><tr><th>Threshold</th><th className="n">Value</th></tr></thead><tbody>
              <tr><td>Liquidity removal: share of remaining pool, within {T.removalWindowSec / 3600} hours</td><td className="n">{T.removalShareMin * 100}% or more</td></tr>
              <tr><td>No purchase recorded: share of realized profit</td><td className="n">{T.zeroBuyShareMin * 100}% or more</td></tr>
              <tr><td>Developer address: share of profit or collapse sells</td><td className="n">{T.devShareMin * 100}% or more</td></tr>
              <tr><td>Early buyers: average buy under {T.earlyBuyFraction * 100}% of peak, share of profit</td><td className="n">{T.earlyShareMin * 100}% or more</td></tr>
              <tr><td>Stampede: wallets selling {usdK(T.windowSellMinUsd)}+ in the collapse</td><td className="n">{T.stampedeSellersMin} or more, none above {T.stampedeTopShareMax * 100}%</td></tr>
              <tr><td>Round-trip wallet (excluded from money figures)</td><td className="n">{T.roundTripMinTrades}+ buys and sells, totals within {T.roundTripTolerance * 100}%</td></tr>
            </tbody></table></div>
          </section>

          <section className="rsec" id="conditions">
            <h2>Contributing conditions</h2>
            <p className="lead">Flags that sit beside the cause. They never change the verdict.</p>
            <div className="causegrid">{Object.entries(CONDITIONS).map(([k, v]) => <div className="cardlite" key={k}><h3>{k}</h3><p>{v}</p></div>)}</div>
          </section>

          <section className="rsec" id="prereg">
            <h2>Pre-registration</h2>
            <p className="lead">The rules and the gold-set split were fixed and hashed before the held-out cases were scored, so the score can be checked against what was committed.</p>
            {pre?.signature ? (
              <>
                <div className="callbox">
                  <h3>Memo recorded on Solana devnet</h3>
                  <p><code className="code-inline" style={{ wordBreak: "break-all" }}>{pre.memo}</code></p>
                  <p style={{ marginTop: 8 }}><a className="u" href={pre.explorer ?? `https://explorer.solana.com/tx/${pre.signature}?cluster=devnet`} target="_blank" rel="noopener">View the devnet transaction</a>{pre.sentAt ? ` · sent ${pre.sentAt.slice(0, 10)}` : ""}</p>
                </div>
                {pre.files?.length ? (
                  <>
                    <h3 style={{ margin: "26px 0 8px", fontSize: 18 }}>What the memo commits to</h3>
                    <p className="small muted" style={{ marginBottom: 10 }}>The memo is the SHA-256 of a manifest listing these files and their hashes.</p>
                    <div className="tablewrap" tabIndex={0} role="region" aria-label="Pre-registered files"><table className="t"><thead><tr><th>File</th><th>Anchored hash (3 Dec)</th><th>At HEAD</th><th>Why it differs</th></tr></thead><tbody>{pre.files.map((f: any) => { const h = head?.rows?.find((x: any) => x.path === f.path); return <tr key={f.path}><td><code>{f.path}</code></td><td><code className="code-inline">{f.sha256.slice(0, 12)}…</code></td><td>{h ? (h.same ? <span>same</span> : <code className="code-inline">{h.head.slice(0, 12)}…</code>) : "not computed"}</td><td className="small">{h ? (h.same ? "Unchanged since the anchor." : h.why) : ""}</td></tr>; })}</tbody></table></div>
                    <div className="callbox" style={{ marginTop: 16 }}>
                      <h3>Check it yourself</h3>
                      <p>Clone the repository and run <code className="code-inline">node scripts/verify-prereg.mjs</code>. It hashes each file as it is now and compares it with the anchored hash in <code className="code-inline">data/public/v1/preregistration.json</code>. To read a frozen file, run <code className="code-inline">git show a31dfa7:docs/RULES-V1.1.md</code> and hash that. The manifest hash must equal the one in the memo above.</p>
                      <p className="small muted" style={{ marginTop: 8 }}>The v1.1 rules and results stay published as the preregistered record: <Link className="u" href="https://github.com/RohanGlitched/morgue/blob/main/docs/RULES-V1.1.md" target="_blank">rules v1.1</Link>, <Link className="u" href="https://github.com/RohanGlitched/morgue/blob/main/docs/PREREGISTRATION.md" target="_blank">preregistration</Link>, <Link className="u" href="https://github.com/RohanGlitched/morgue/blob/main/docs/PREREGISTRATION-ERRATUM.md" target="_blank">erratum</Link> (the freeze date in the file is wrong; the chain says 3 December 20:26 UTC).</p>
                    </div>
                  </>
                ) : null}
              </>
            ) : <Pending what="Memo transaction not published yet">The memo hash and its devnet transaction link appear here once the backend publishes them. Until then no hash is shown.</Pending>}
          </section>

          <section className="rsec" id="changes">
            <h2>Rules versions</h2>
            <div className="prose">
              <h3>v1.2 (current, 5 December, after external review)</h3>
              <ul>
                <li><b>Collapsed</b> means the pool reserve is under $5,000 and trading is under 0.5% of the token's own peak for 14 days. It does not mean the pool is empty; most collapsed tokens still hold $1,500 to $4,600.</li>
                <li><b>Pool removal (W1, W2)</b> needs four conditions at once: half or more of the remaining liquidity removed within 48 hours, the removal at or before the collapse, a remover who is a net withdrawer, and a removal of at least $1,000 and 10% of peak liquidity.</li>
                <li><b>Fast fall, many sellers (S) and Slow fall (F) are patterns, not causes.</b> The first needs 20 or more wallets selling $500 or more in the collapse window; the second is the absence of a 90% fall within 24 hours of the peak.</li>
                <li>Cohort hygiene removes re-pooled old tokens and cases whose recorded peak is after the time of death.</li>
                <li>The figure beside a label is an uncalibrated rule score from a hand-set table, not a probability.</li>
                <li>v1.1 results stay visible next to v1.2, with the differences listed in <a className="u" href="https://github.com/RohanGlitched/morgue/blob/main/docs/RULES-V1.2.md" target="_blank" rel="noopener">docs/RULES-V1.2.md</a>.</li>
              </ul>
              <h3>v1.1 (preregistered)</h3>
              <ul>
                <li>Round-trip wallets (many buys and sells with matching totals, typical of volume bots) are shown but excluded from money in, every profit share and the notability test.</li>
                <li>Pre-held supply, early-buyer and stampede verdicts require a 90% fall within a day; fades require a slow decline.</li>
                <li>A peak on a dust-volume day is ignored when a real-volume day exists, and the still-open UTC day is not treated as a close.</li>
              </ul>
              <h3>v1.0 (preliminary)</h3>
              <p>First published run. It overcounted pool-making copycats because volume bots passed the notability test. Its numbers are superseded, not deleted.</p>
            </div>
          </section>

          <section className="rsec" id="limits">
            <h2>Limits</h2>
            <div className="limits">
              <div><b>Top 50 wallets only.</b> Profit shares describe the 50 most profitable wallets, as Coingecko ranks them.</div>
              <div><b>"No purchase recorded" is not "insider".</b> The wallet may have received the tokens another way.</div>
              <div><b>Hand-set table.</b> The probability table is set by hand and checked against the gold set; it has not been fitted statistically.</div>
              <div><b>Bots trade dead pools.</b> Last trade is not time of death.</div>
              <div><b>Coverage.</b> PumpSwap and Meteora DAMM v2 pools quoted in SOL, USDC or USDT.</div>
              <div><b>Labels are not accusations.</b> They describe what the data shows.</div>
            </div>
            <div className="cite"><p><b>Questions or corrections?</b> Every case page lists its evidence, so an error can be pointed to exactly.</p><Link className="btn alt" href="/validation">See how we test it</Link></div>
          </section>
        </div>
      </div>
    </div>
  );
}
