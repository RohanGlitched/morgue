import Link from "next/link";
import type { Metadata } from "next";
import "./report.css";
import { getReport, getIndex } from "@/server/data";
import { loadOptional } from "@/ui/load";
import { BANDS, CAUSE_LABEL, ORIGIN_LABEL, colorVar } from "@/ui/causes";
import { Stat, ShareRow, Attribution, Pending, Card, CopyButton, CauseBadge } from "@/ui";
import { d, dtu, pct, range, usd, usdc, ageTxt, minTxt, int } from "@/ui/fmt";
import type { VerdictCode } from "@/core/causes";

export const revalidate = 3600;
export const metadata: Metadata = { title: "Causes of death on Solana, May to November 2026", description: "How notable Solana tokens died: cause shares with 95% intervals, who took the profit, how fast, and what limits the data." };

const TOC = [["summary", "Summary"], ["causes", "Causes of death"], ["origin", "By origin"], ["profit", "Who took the profit"], ["speed", "Time to death"], ["market", "Market weeks"], ["rent", "Rent left behind"], ["admission", "Not admitted"], ["reconcile", "Versus live trackers"], ["limits", "Limits"], ["cite", "Cite this"]];

export default async function Report() {
  const [r, idx, recon] = await Promise.all([getReport(), getIndex(), loadOptional("reconciliation.json")]);
  if (!r) return <div className="wrap page-head"><h1>Report</h1><Pending what="Not published yet">The dataset has not been generated.</Pending></div>;
  const N = r.n.admitted, cs = r.csmf, p: any = { ...r.profits, zeroBuyShare: r.profits.zeroBuyShare ?? (r.profits as any).zeroBuy };
  const snap = `${dtu(r.snapshotAt)}`;
  const W = (c: any) => (c.W1?.value ?? 0) + (c.W2?.value ?? 0);
  const org = r.byOrigin;
  const f = r.funnel as Record<string, any>;
  const order: VerdictCode[] = ["F", "S", "W1", "E", "P", "D", "W2", "U"];
  const maxS = Math.max(...order.map((c) => cs[c].value)) * 1.15;
  const hrsN = r.hours.reduce((a, b) => a + b, 0), hmax = Math.max(...r.hours, 1);
  // market weeks: weeks where the dataset's weekly SOL series fell 5% or more on the week before
  const wk = r.weekly.filter((w) => w.sol != null);
  const flagged = wk.map((w, i) => ({ ...w, ch: i && wk[i - 1].sol ? w.sol! / wk[i - 1].sol! - 1 : null }));
  const dd = flagged.filter((w) => w.ch != null && w.ch <= -0.05), nodd = flagged.filter((w) => w.ch != null && w.ch > -0.05);
  const dA = dd.reduce((a, w) => a + w.deaths, 0), dB = nodd.reduce((a, w) => a + w.deaths, 0);
  const rr = dd.length && nodd.length && dA && dB ? dA / dd.length / (dB / nodd.length) : null;
  const se = rr ? Math.sqrt(1 / dA + 1 / dB) : 0;
  const wmax = Math.max(...flagged.map((w) => w.deaths), 1);
  const citation = `Morgue (2026). Causes of death on Solana, May to November 2026. ${r.preliminary ? "Preliminary cohort" : "Cohort"} of ${N} tokens, rules v${r.rules}, data snapshot ${snap}. Data provided by Coingecko.`;
  const bibtex = `@misc{morgue2026,\n  title  = {Causes of death on Solana, May to November 2026},\n  author = {Morgue},\n  year   = {2026},\n  note   = {Cohort of ${N} tokens, rules v${r.rules}, snapshot ${snap}. Data provided by Coingecko}\n}`;
  const na: Record<string, number> = f.notAdmitted ?? {};
  const rentSol: number = (r.leftBehind as any).rentSol ?? r.leftBehind.rentSolEstimate; const rentIsEstimate = (r.leftBehind as any).rentSol == null;
  const ex = (r as any).excess?.pooled as { ratio: number; lo: number; hi: number } | undefined;
  const ttd = (r as any).timeToDeath?.byCause as Record<string, { n: number; median: number }> | undefined;
  const rt = (p as any).roundTripIn as number | undefined;
  return (
    <div className="wrap">
      <header className="page-head">
        <span className="eyebrow">Report · rules v{r.rules} · snapshot {snap}</span>
        <h1>Causes of death on Solana, May to November 2026</h1>
        <p className="lede">How {N} notable Solana tokens died, how fast, and who took the profit. Every number here is read from the published dataset, and every share carries its sample size and a 95% interval.{r.preliminary ? " This is a preliminary cohort and says so wherever it matters." : ""}</p>
        <div className="meta"><span className="chip static">n = {N} tokens</span><span className="chip static">Born {r.cohort.born[0]} to {r.cohort.born[1]}</span><span className="chip static">{r.cohort.dexes.join(" + ")}</span></div>
      </header>
      <div className="layout-toc" style={{ marginTop: 28 }}>
        <nav className="toc" aria-label="On this page"><h2>On this page</h2>{TOC.map(([id, l]) => <a key={id} href={`#${id}`}>{l}</a>)}</nav>
        <div>
          <section className="rsec" id="summary">
            <h2>Summary</h2>
            <p className="lead">A token counts as dead when almost nothing is left in its pool and real trading has stopped. For each one we ask what most probably killed it.</p>
            <div className="stat-row">
              <Stat value={pct(cs.F.value, 0)} label="faded: trading thinned out with no shock" ci={range(cs.F.lo, cs.F.hi)} n={N} />
              <Stat value={pct(cs.S.value, 0)} label="stampede: many sellers at once" ci={range(cs.S.lo, cs.S.hi)} n={N} />
              <Stat value={pct(W(cs), 0)} label="liquidity pulled by a wallet" ci={range((cs.W1?.lo ?? 0) + (cs.W2?.lo ?? 0), (cs.W1?.hi ?? 0) + (cs.W2?.hi ?? 0))} n={N} />
              <Stat value={pct(p.zeroBuyShare.value, 0)} label="of realized profit went to wallets with no purchase recorded by Coingecko" ci={range(p.zeroBuyShare.lo, p.zeroBuyShare.hi)} n={N} />
            </div>
          </section>

          <section className="rsec" id="causes">
            <h2>Causes of death</h2>
            <p className="lead">Each token gets a probability for every cause. A share is the sum of those probabilities over the cohort. The whisker is a 95% bootstrap interval, 2,000 resamples, seeded so it can be reproduced.</p>
            <div className="bars">
              {order.map((c) => <ShareRow key={c} label={CAUSE_LABEL[c]} sub={BANDS.find((b) => b.codes.includes(c))!.plain} v={cs[c].value} lo={cs[c].lo} hi={cs[c].hi} max={maxS} color={colorVar(c.charAt(0))} />)}
            </div>
            <p className="note">n = {N}. Verdicts: {r.status.probable} probable, {r.status.possible} possible, {r.status.undetermined} undetermined (the evidence did not point to one cause).</p>
            <div className="tablewrap" tabIndex={0} role="region" aria-label="Table 1" style={{ marginTop: 18 }}>
              <table className="t"><thead><tr><th>Cause</th><th className="n">Share</th><th className="n">95% interval</th><th className="n">Median age at death</th><th className="n">n</th></tr></thead>
                <tbody>{order.map((c) => { const m = r.speed.ageMedianHoursByCause[c]; return <tr key={c}><td><CauseBadge code={c} long /></td><td className="n">{pct(cs[c].value)}</td><td className="n">{range(cs[c].lo, cs[c].hi)}</td><td className="n">{m ? ageTxt(m.median) : "n/a"}</td><td className="n">{m?.n ?? 0}</td></tr>; })}</tbody></table>
            </div>
          </section>

          <section className="rsec" id="origin">
            <h2>How a token was launched changes how it dies</h2>
            <p className="lead">Pump.fun graduates and pools made by hand behave differently, so they are reported apart. Groups under 20 tokens are listed but not interpreted.</p>
            <div className="tablewrap" tabIndex={0} role="region" aria-label="Table 2"><table className="t"><thead><tr><th>Origin</th><th className="n">n</th><th className="n">Faded</th><th className="n">Stampede</th><th className="n">Liquidity pulled</th></tr></thead>
              <tbody>{org.map((o) => <tr key={o.origin}><td>{ORIGIN_LABEL[o.origin]}{o.n < 20 && <div className="faint small">too few to judge</div>}</td><td className="n">{o.n}</td><td className="n">{pct(o.csmf.F.value)}</td><td className="n">{pct(o.csmf.S.value)}</td><td className="n"><b>{pct(W(o.csmf))}</b><div className="faint small">{range((o.csmf.W1?.lo ?? 0) + (o.csmf.W2?.lo ?? 0), (o.csmf.W1?.hi ?? 0) + (o.csmf.W2?.hi ?? 0))}</div></td></tr>)}</tbody></table></div>
            <p className="note">The liquidity-pulled interval adds the two sub-causes and is indicative only.</p>
          </section>

          <section className="rsec" id="profit">
            <h2>Who took the profit</h2>
            <p className="lead">Among each token's 50 most profitable wallets, as Coingecko ranks them, {usdc(p.profit)} was realized on {usdc(p.moneyIn)} put in. This is the winners' side of the book; losers are not in the top 50.</p>
            <div className="bars">
              <ShareRow label="No purchase recorded by Coingecko" sub="the data shows no buy by the wallet; it may have received the tokens another way" v={p.zeroBuyShare.value} lo={p.zeroBuyShare.lo} hi={p.zeroBuyShare.hi} max={0.4} color="var(--c-P)" />
              <ShareRow label="Early buyers" sub="average buy under a tenth of the peak price" v={p.earlyShare.value} lo={p.earlyShare.lo} hi={p.earlyShare.hi} max={0.4} color="var(--c-E)" />
              <ShareRow label="Listed developer address" v={p.developerShare.value} lo={p.developerShare.lo} hi={p.developerShare.hi} max={0.4} color="var(--c-D)" />
            </div>
            <div className="kv" style={{ marginTop: 28 }}>
              <Stat value={`$${Math.round(p.backPer100.value)}`} label="paid out per $100 put in" ci={`95% interval $${Math.round(p.backPer100.lo)} to $${Math.round(p.backPer100.hi)}`} n={N} />
              {rt != null && <Stat value={pct(rt / p.moneyIn, 0)} label="of money in came from round-trip wallets (20+ buys and 20+ sells, totals within 3%), which look like volume bots" n={(p as any).roundTripCases} />}
              {p.backPer100NoRoundTrip && rt != null && <Stat value={`$${Math.round(p.backPer100NoRoundTrip.value)}`} label="paid out per $100 once round-trip wallets are removed" ci={`95% interval $${Math.round(p.backPer100NoRoundTrip.lo)} to $${Math.round(p.backPer100NoRoundTrip.hi)}`} />}
              <Stat value={usd(p.medianTopTake)} label="median profit taken by a token's top wallet" n={N} />
            </div>
            <Attribution>Wallet rankings and trades</Attribution>
          </section>

          <section className="rsec" id="speed">
            <h2>Time to death</h2>
            <p className="lead">Age is measured from the pool's creation to the time of collapse. Deaths found from daily candles are timed to the end of that UTC day.</p>
            <div className="bars">
              {r.speed.ageBuckets.map((b) => { const mx = Math.max(...r.speed.ageBuckets.map((x) => x.n)); return <div className="brow" key={b.label}><div className="lab">{b.label}</div><div className="tr" aria-hidden="true"><div className="fill" style={{ width: `${(b.n / mx) * 100}%`, ["--cc" as string]: "var(--ink3)" }} /></div><div className="val">{b.n} <small>{pct(b.n / N, 0)}</small></div></div>; })}
            </div>
            <div className="kv" style={{ marginTop: 28 }}>
              {r.speed.minutesAfterGraduation.median != null && <Stat value={minTxt(r.speed.minutesAfterGraduation.median)} label="median time from pump.fun graduation to a 90% fall" ci={`middle half ${minTxt(r.speed.minutesAfterGraduation.q1!)} to ${minTxt(r.speed.minutesAfterGraduation.q3!)}`} n={r.speed.minutesAfterGraduation.n} />}
            </div>
            <h3 style={{ marginTop: 32, fontSize: 18 }}>Mechanism of collapse</h3>
            <div className="bars" style={{ marginTop: 12 }}>{Object.entries(r.mechanisms).map(([k, v]) => <div className="brow" key={k}><div className="lab" style={{ textTransform: "capitalize" }}>{k}</div><div className="tr" aria-hidden="true"><div className="fill" style={{ width: `${(v / N) * 100}%`, ["--cc" as string]: "var(--ink3)" }} /></div><div className="val">{v} <small>{pct(v / N, 0)}</small></div></div>)}</div>
            <p className="note">Sudden: 90% fall within 10 minutes. Rapid: within a day. Slow: longer. Drained: pool emptied by withdrawals. <Link className="u" href="/method#mechanisms">Definitions</Link>.</p>
            <h3 style={{ marginTop: 32, fontSize: 18 }}>Hour of death (UTC)</h3>
            <div className="hours" role="img" aria-label={`Deaths by hour of day, n = ${hrsN}`}>{r.hours.map((h, i) => <div key={i} style={{ height: `${(h / hmax) * 100}%` }} />)}</div>
            <div className="hours-axis"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span></div>
            <p className="note">n = {hrsN} deaths timed to the minute. No hour stands out at this sample size.</p>
          </section>

          <section className="rsec" id="market">
            <h2>Deaths in weeks when SOL fell</h2>
            <p className="lead">Do more tokens die when the market falls? We compare weeks where the dataset's weekly SOL price fell 5% or more against the week before, with all other weeks. This is descriptive, not causal.</p>
            {flagged.length >= 6 ? (
              <>
                <div className="wk" role="img" aria-label="Deaths per week; weeks when SOL fell 5% or more are highlighted">{flagged.map((w) => <div key={w.week} className={w.ch != null && w.ch <= -0.05 ? "dd" : ""} style={{ height: `${(w.deaths / wmax) * 100}%` }} title={`${d(w.week)}: ${w.deaths} deaths`} />)}</div>
                <div className="hours-axis"><span>{d(flagged[0].week)}</span><span>Deaths per week; orange = SOL fell 5%+ that week</span><span>{d(flagged[flagged.length - 1].week)}</span></div>
                <div className="kv" style={{ marginTop: 24 }}>
                  <Stat value={`${(dA / Math.max(1, dd.length)).toFixed(1)}`} label={`deaths per week across ${dd.length} drawdown weeks`} n={dA} />
                  <Stat value={`${(dB / Math.max(1, nodd.length)).toFixed(1)}`} label={`deaths per week across ${nodd.length} other weeks`} n={dB} />
                  {ex ? <Stat value={`${ex.ratio.toFixed(2)}x`} label="deaths relative to expected in SOL drawdown weeks (pooled)" ci={`95% interval ${ex.lo.toFixed(2)} to ${ex.hi.toFixed(2)}`} /> : rr != null ? <Stat value={`${rr.toFixed(2)}x`} label="rate ratio, drawdown weeks to other weeks" ci={`approx. 95% interval ${Math.exp(Math.log(rr) - 1.96 * se).toFixed(2)} to ${Math.exp(Math.log(rr) + 1.96 * se).toFixed(2)}`} /> : <Pending what="Rate ratio">Needs deaths in both kinds of week.</Pending>}
                </div>
                <p className="note">{rr != null ? (Math.exp(Math.log(rr) - 1.96 * se) <= 1 && Math.exp(Math.log(rr) + 1.96 * se) >= 1 ? "The interval includes 1, so there is no clear excess of deaths in falling weeks. " : "The interval excludes 1. ") : ""}Interval from the Poisson approximation on log rate ratio; weeks overlap, so treat it as indicative. The cohort samples one creation day in seven, which scales both groups equally.</p>
              </>
            ) : <Pending what="Market weeks">The cohort does not yet carry enough weekly SOL prices to compare weeks.</Pending>}
          </section>

          <section className="rsec" id="rent">
            <h2>Rent left behind</h2>
            <p className="lead">Every holder account locks a little SOL as rent, which can be recovered by closing it. This is what the dead tokens in the cohort leave in holders' wallets.</p>
            <div className="kv">
              <Stat value={int(r.leftBehind.holdersAtDeath)} label="holder accounts still open at death" n={r.leftBehind.casesWithHolders} />
              <Stat value={`~${int((rentSol))} SOL`} label={rentIsEstimate ? "rent locked in them (estimate: holders times typical account rent)" : "rent locked in them, from the accounts' actual balances"} />
              <Stat value={`${r.dust.lastTradeAfterBreath14d} of ${r.dust.n}`} label="tokens show a trade more than 14 days after their last real trading day: bots trade dead pools" />
              <Stat value={`${r.repeatDevelopers.addresses}`} label={`developer address${r.repeatDevelopers.addresses === 1 ? "" : "es"} listed on 3 or more dead tokens (${r.repeatDevelopers.deaths} deaths)`} />
            </div>
            {rentIsEstimate && <p className="note">The wallet check replaces the estimate with each account's real balance.</p>}
          </section>

          <section className="rsec" id="admission">
            <h2>Not admitted</h2>
            <div className="callbox">
              <h3>What was left out, and why</h3>
              <p>{f.enumerated} pools were listed; {f.examined ?? N} became cases. These were not admitted:</p>
              <ul>
                {Object.entries(na).map(([k, v]) => <li key={k}><b>{v}</b> {k}</li>)}
                {f.alive != null && <li><b>{f.alive}</b> still alive at the snapshot</li>}
              </ul>
              <p style={{ marginTop: 10 }}>The cohort is {r.preliminary ? "a sample of one creation day in seven" : "every creation day"}, notable tokens only (holder floor {f.holderMin}), on {r.cohort.dexes.join(" and ")}. It is not a census of Solana.</p>
            </div>
          </section>

          <section className="rsec" id="reconcile">
            <h2>Versus live trackers</h2>
            <p className="lead">Live token trackers started publishing on 1 December. We reconcile our counts against them over the overlap, and list every difference.</p>
            {recon?.rows?.length ? (
              <div className="tablewrap" tabIndex={0} role="region" aria-label="Table 3"><table className="t"><thead><tr><th>Tracker</th><th className="n">Theirs</th><th className="n">Morgue</th><th>Note</th></tr></thead><tbody>{recon.rows.map((x: any, i: number) => <tr key={i}><td>{x.tracker}</td><td className="n">{x.theirs}</td><td className="n">{x.ours}</td><td>{x.note}</td></tr>)}</tbody></table></div>
            ) : <Pending what="Reconciliation not published">It needs the overlap window after 1 December. Until then no comparison number is shown.</Pending>}
          </section>

          <section className="rsec" id="limits">
            <h2>Limits</h2>
            <div className="limits">
              <div><b>Only the top 50 wallets per token.</b> Profit shares describe the 50 most profitable wallets, as Coingecko ranks them.</div>
              <div><b>"No purchase recorded" is not "insider".</b> It means the data shows no buy. The wallet may have received the tokens another way.</div>
              <div><b>Bots trade dead pools.</b> The last trade is not the time of death, so we date death from the collapse.</div>
              <div><b>Shares are model estimates.</b> They are tested against a hand-read gold set on the <Link className="u" href="/validation">validation page</Link>.</div>
              <div><b>Preliminary means preliminary.</b> {r.preliminary ? "The cohort samples creation days; the full run will replace these numbers." : "Rules versions are listed on the method page."}</div>
              <div><b>Labels describe data, not people.</b> No cause is an accusation against a wallet.</div>
            </div>
          </section>

          <section className="rsec" id="cite">
            <h2>Cite this</h2>
            <div className="cite"><p><b>Plain text.</b> {citation}</p><CopyButton text={citation} /></div>
            <div className="cite"><div><p><b>BibTeX.</b></p><div className="codeblock" tabIndex={0}>{bibtex}</div></div><CopyButton text={bibtex} label="Copy BibTeX" /></div>
            <p className="note">To cite one token, use its case number and mint, for example the <Link className="u" href="/cases">case files</Link>. The data snapshot time above pins the numbers. <Link className="u" href="/method">Method</Link> · <Link className="u" href="/validation">Validation</Link></p>
            <Attribution>Pool, price and trader data</Attribution>
          </section>
        </div>
      </div>
    </div>
  );
}
