import Link from "next/link";
import type { Metadata } from "next";
import "./report.css";
import { getReport, getIndex } from "@/server/data";
import { loadOptional } from "@/ui/load";
import { BANDS, CAUSE_LABEL, ORIGIN_LABEL, colorVar } from "@/ui/causes";
import { Stat, ShareRow, Attribution, Pending, Card, CopyButton, CauseBadge } from "@/ui";
import { BarChart, Lifelines } from "@/components/charts";
import { d, dtu, pct, range, usd, usdc, ageTxt, minTxt, int } from "@/ui/fmt";
import type { VerdictCode } from "@/core/causes";

export const revalidate = 3600;
export const metadata: Metadata = { title: "Causes of death on Solana, May to November 2026", description: "How notable Solana tokens died: cause shares with 95% intervals, who took the profit, how fast, and what limits the data." };

const TOC = [["summary", "Summary"], ["causes", "Causes of death"], ["origin", "By origin"], ["profit", "Who took the profit"], ["supply", "Who got in first"], ["speed", "Time to death"], ["market", "Market weeks"], ["rent", "Rent left behind"], ["admission", "Not admitted"], ["reconcile", "Versus live trackers"], ["limits", "Limits"], ["cite", "Cite this"]];

export default async function Report() {
  const [r, idx, recon, sup, ins] = await Promise.all([getReport(), getIndex(), loadOptional("reconciliation.json"), loadOptional("supply/index.json"), loadOptional("insight.json")]);
  if (!r) return <div className="wrap page-head"><h1>Report</h1><Pending what="Not published yet">The dataset has not been generated.</Pending></div>;
  const N = idx.cases.filter((c) => !c.pending).length, cs = r.csmf, p: any = { ...r.profits, zeroBuyShare: r.profits.zeroBuyShare ?? (r.profits as any).zeroBuy };
  const snap = `${dtu(r.snapshotAt)}`;
  const W = (c: any) => (c.W1?.value ?? 0) + (c.W2?.value ?? 0);
  const org = r.byOrigin;
  const f = r.funnel as Record<string, any>;
  const order: VerdictCode[] = ["F", "S", "W1", "E", "P", "D", "W2", "U"];
  const maxS = Math.max(...order.map((c) => cs[c].value)) * 1.15;
  const life = idx.cases.filter((c) => !c.pending && c.ageAtDeathHours != null).map((c) => ({ code: c.code, h: c.ageAtDeathHours }));
  const hrsN = r.hours.reduce((a, b) => a + b, 0), hmax = Math.max(...r.hours, 1);
  // market weeks: weeks where the dataset's weekly SOL series fell 5% or more on the week before
  const wk = r.weekly.filter((w) => w.sol != null);
  const flagged = wk.map((w, i) => ({ ...w, ch: i && wk[i - 1].sol ? w.sol! / wk[i - 1].sol! - 1 : null }));
  const dd = flagged.filter((w) => w.ch != null && w.ch <= -0.05), nodd = flagged.filter((w) => w.ch != null && w.ch > -0.05);
  const dA = dd.reduce((a, w) => a + w.deaths, 0), dB = nodd.reduce((a, w) => a + w.deaths, 0);
  const rr = dd.length && nodd.length && dA && dB ? dA / dd.length / (dB / nodd.length) : null;
  const se = rr ? Math.sqrt(1 / dA + 1 / dB) : 0;
  const hi = r.hours.indexOf(Math.max(...r.hours)), lo = r.hours.indexOf(Math.min(...r.hours));
  const bornEnd = Date.parse(r.cohort.born[1] + "T00:00:00Z") / 1000, bornStart = Date.parse(r.cohort.born[0] + "T00:00:00Z") / 1000;
  const xw: any[] = (r as any).excess?.weeks ?? flagged;
  const lastFull = xw.findIndex((w) => w.week > bornEnd);
  const firstPartial = xw.length && xw[0].week < bornStart ? 1 : 0;
  const wkBands = [...(firstPartial ? [{ from: 0, to: 1, text: "Partial" }] : []), ...(lastFull > 0 ? [{ from: lastFull, to: xw.length, text: `Incomplete: no tokens born after ${d(bornEnd)} are in the cohort, so deaths fall away` }] : [])];
  const citation = `Morgue (2026). Causes of death on Solana, May to November 2026. ${r.preliminary ? "Preliminary cohort" : "Cohort"} of ${N} tokens, rules v${r.rules}, data snapshot ${snap}. Data provided by Coingecko.`;
  const bibtex = `@misc{morgue2026,\n  title  = {Causes of death on Solana, May to November 2026},\n  author = {Morgue},\n  year   = {2026},\n  note   = {Cohort of ${N} tokens, rules v${r.rules}, snapshot ${snap}. Data provided by Coingecko}\n}`;
  const na: Record<string, number> = f.notAdmitted ?? {};
  const rentSol: number = (r.leftBehind as any).rentSol ?? r.leftBehind.rentSolEstimate; const rentIsEstimate = (r.leftBehind as any).rentSol == null;
  const ex = (r as any).excess?.pooled as { ratio: number; lo: number; hi: number } | undefined;
  const ttd = (r as any).timeToDeath?.byCause as Record<string, { n: number; median: number }> | undefined;
  const rt = (p as any).roundTripIn as number | undefined;
  const v12: any = (r as any).v12 ?? null;
  const exc: any = (r as any).excess ?? null;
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
            <p className="lead">A token counts as dead when almost nothing is left in its pool and it has had no real trading for 14 days. For each one we ask what most probably killed it.</p>
            {recon?.morgue?.casesWithRemovalEvent && <p className="note">Two removal counts, both true: {int(idx.cases.filter((c) => !c.pending && (c.code === "W1" || c.code === "W2")).length)} tokens are labelled liquidity removed, and {int(recon.morgue.casesWithRemovalEvent.k)} ({pct(recon.morgue.casesWithRemovalEvent.value, 1)}) had some liquidity removal recorded. A recorded removal does not by itself decide the cause; see the comparison with live trackers below.</p>}
            <div className="stat-row">
              <Stat value={pct(cs.F.value, 0)} label="slow fall: no 90% fall within a day of the peak" ci={range(cs.F.lo, cs.F.hi)} n={N} />
              <Stat value={pct(cs.S.value, 0)} label="fast fall, many sellers: 20 or more wallets sold at once" ci={range(cs.S.lo, cs.S.hi)} n={N} />
              <Stat value={pct(W(cs), 0)} label="liquidity removed by a wallet" ci={range((cs.W1?.lo ?? 0) + (cs.W2?.lo ?? 0), (cs.W1?.hi ?? 0) + (cs.W2?.hi ?? 0))} n={N} />
              <Stat value={pct(p.zeroBuyShare.value, 0)} label="of realized profit went to wallets with no purchase recorded by Coingecko" ci={range(p.zeroBuyShare.lo, p.zeroBuyShare.hi)} n={N} />
            </div>
          </section>

          <section className="rsec" id="causes">
            <h2>Causes of death</h2>
            <p className="lead">Each token gets a rule score for every cause. A share is the sum of those scores over the cohort. The whisker is a 95% bootstrap interval, 2,000 resamples, seeded so it can be reproduced.</p>
            <div className="bars">
              {order.map((c) => <ShareRow key={c} label={CAUSE_LABEL[c]} sub={BANDS.find((b) => b.codes.includes(c))!.plain} v={cs[c].value} lo={cs[c].lo} hi={cs[c].hi} max={maxS} color={colorVar(c.charAt(0))} />)}
            </div>
            {v12?.uncertainty && (
              <details className="disclose" style={{ marginTop: 14 }}>
                <summary>Three ways to read the uncertainty in these shares</summary>
                <p className="note">{v12.uncertainty.caseLevel}</p>
                <div className="tablewrap" tabIndex={0} role="region" aria-label="Share uncertainty three ways"><table className="t"><thead><tr><th>Cause</th><th className="n">Case bootstrap</th><th className="n">By calendar week</th><th className="n">Rule sensitivity</th></tr></thead><tbody>{order.map((c) => { const cl = v12.uncertainty.clusterByWeek?.byCode?.[c], ru = v12.uncertainty.ruleUncertainty?.byCode?.[c]; return <tr key={c}><td><CauseBadge code={c} /></td><td className="n">{range(cs[c].lo, cs[c].hi)}</td><td className="n">{cl ? range(cl.lo, cl.hi) : "n/a"}</td><td className="n">{ru ? range(ru.lo, ru.hi) : "n/a"}</td></tr>; })}</tbody></table></div>
                <p className="note"><b>By calendar week:</b> {v12.uncertainty.clusterByWeek?.method} <b>Rule sensitivity:</b> {v12.uncertainty.ruleUncertainty?.method}</p>
              </details>
            )}
            <p className="note">{v12?.uncertainty?.scoreNote ?? "The probability behind a verdict is an uncalibrated rule score, not a measured chance of being right."}</p>
            <p className="note">n = {N}. Verdicts: {r.status.probable} probable, {r.status.possible} possible, {r.status.undetermined} undetermined (the evidence did not point to one cause).</p>
            <div className="tablewrap" tabIndex={0} role="region" aria-label="Table 1" style={{ marginTop: 18 }}>
              <table className="t"><thead><tr><th>Cause</th><th className="n">Share</th><th className="n">95% interval</th><th className="n">Median age at death</th><th className="n">n</th></tr></thead>
                <tbody>{order.map((c) => { const m = r.speed.ageMedianHoursByCause[c]; return <tr key={c}><td><CauseBadge code={c} long /></td><td className="n">{pct(cs[c].value)}</td><td className="n">{range(cs[c].lo, cs[c].hi)}</td><td className="n">{m ? ageTxt(m.median) : "n/a"}</td><td className="n">{m?.n ?? 0}</td></tr>; })}</tbody></table>
            </div>
          </section>

          <section className="rsec" id="origin">
            <h2>How a token was launched changes how it dies</h2>
            <p className="lead">Pump.fun graduates and pools made by hand behave differently, so they are reported apart. Groups under 20 tokens are listed but not interpreted.</p>
            <div className="tablewrap" tabIndex={0} role="region" aria-label="Table 2"><table className="t"><thead><tr><th>Origin</th><th className="n">n</th><th className="n">Slow fall</th><th className="n">Fast fall</th><th className="n">Liquidity removed</th></tr></thead>
              <tbody>{org.map((o) => <tr key={o.origin}><td>{ORIGIN_LABEL[o.origin]}{o.n < 20 && <div className="faint small">too few to judge</div>}</td><td className="n">{o.n}</td><td className="n">{pct(o.csmf.F.value)}</td><td className="n">{pct(o.csmf.S.value)}</td><td className="n"><b>{pct(W(o.csmf))}</b><div className="faint small">{range((o.csmf.W1?.lo ?? 0) + (o.csmf.W2?.lo ?? 0), (o.csmf.W1?.hi ?? 0) + (o.csmf.W2?.hi ?? 0))}</div></td></tr>)}</tbody></table></div>
            <p className="note">The liquidity-removed interval adds the two sub-causes and is indicative only.</p>
          </section>

          <section className="rsec" id="profit">
            <h2>Who took the profit</h2>
            <p className="lead">{p.scope ?? "Among each token's 50 most profitable wallets, as Coingecko ranks them."} {usdc(p.profit)} was realized on {usdc(p.moneyIn)} put in. This is the winners' side of the book; losers are not in the top 50.</p>
            <div className="bars">
              <ShareRow label="No purchase recorded by Coingecko" sub="the data shows no buy by the wallet; it may have received the tokens another way" v={p.zeroBuyShare.value} lo={p.zeroBuyShare.lo} hi={p.zeroBuyShare.hi} max={0.4} color="var(--c-P)" />
              <ShareRow label="Early buyers" sub="average buy under a tenth of the peak price" v={p.earlyShare.value} lo={p.earlyShare.lo} hi={p.earlyShare.hi} max={0.4} color="var(--c-E)" />
              <ShareRow label="Listed developer address" v={p.developerShare.value} lo={p.developerShare.lo} hi={p.developerShare.hi} max={0.4} color="var(--c-D)" />
            </div>
            <div className="kv" style={{ marginTop: 28 }}>
              <Stat value={`$${Math.round(p.backPer100.value)}`} label="back for each $100 the top-50 wallets put in. Winners only: losing wallets are not in this figure, so it is not an average return" ci={`95% interval $${Math.round(p.backPer100.lo)} to $${Math.round(p.backPer100.hi)}`} n={N} />
              {rt != null && <Stat value={pct(rt / p.moneyIn, 0)} label="of money in came from round-trip wallets (20+ buys and 20+ sells, totals within 3%), which look like volume bots" n={(p as any).roundTripCases} />}
                            <Stat value={usd(p.medianTopTake)} label="median profit taken by a token's top wallet" n={N} />
            </div>
            {p.backPer100NoRoundTrip && rt != null && <p className="note">With round-trip wallets removed the figure is ${Math.round(p.backPer100NoRoundTrip.value)} (95% interval ${Math.round(p.backPer100NoRoundTrip.lo)} to ${Math.round(p.backPer100NoRoundTrip.hi)}), so volume bots do not drive it.</p>}
            <Attribution>Wallet rankings and trades</Attribution>
          </section>

          {sup?.launchSlotOrTransferProfit && (() => {
            const L = ins?.launchSlotOrTransferProfit ? { ...sup.launchSlotOrTransferProfit, ...ins.launchSlotOrTransferProfit, ci95Bootstrap: ins.launchSlotOrTransferProfit.ci95, ci95BootstrapCoveredWallets: ins.launchSlotOrTransferProfit.ci95Covered } : sup.launchSlotOrTransferProfit;
            const cov = ins?.coverage ?? { tokensRead: sup.tokensCovered, share: sup.coverageOfCohort?.share };
            const coh = ins?.cohort ?? sup.tokensInCohort;
            return (
              <section className="rsec" id="supply">
                <h2>Who got in first</h2>
                {L.sentence ? <p className="lead">{L.sentence}</p> : null}
                <p className="lead">For {int(cov.tokensRead)} of {int(coh)} tokens we read the first transactions on chain: the launch slot, the move to the pool, and where each top wallet's first tokens came from.</p>
                <div className="kv">
                  <Stat value={pct(L.shareOfTop50Profit, 0)} label="of top-50 profit went to wallets that got their first tokens in the launch slot or by transfer from another wallet" ci={`95% interval ${pct(L.ci95Bootstrap.lo, 0)} to ${pct(L.ci95Bootstrap.hi, 0)}`} n={L.n} />
                  <Stat value={pct(L.shareOfCoveredTopWalletsProfit, 0)} label="of the profit of the wallets we could read" ci={`95% interval ${pct(L.ci95BootstrapCoveredWallets.lo, 0)} to ${pct(L.ci95BootstrapCoveredWallets.hi, 0)}`} n={L.n} />
                  {sup.bundles?.tokensWithCreationBundleOver50pct != null && <Stat value={int(sup.bundles.tokensWithCreationBundleOver50pct)} label="tokens where over half the supply was bought in one launch slot" n={sup.tokensCovered} />}
                </div>
                <p className="note">The first figure is a lower bound: only the top 6 to 10 wallets per token are read, not all 50. {cov.share != null ? `The ${int(cov.tokensRead)} tokens are ${pct(cov.share, 1)} of the cohort, so this describes the tokens read, not all of them.` : ""} On the chain check, {sup.chainCheck?.disagrees} of {int((sup.chainCheck?.agrees ?? 0) + (sup.chainCheck?.disagrees ?? 0))} checkable labels disagree with the supply path and carry a banner on their case page.</p>
                <Attribution>Solana transactions read from public RPC</Attribution>
              </section>
            );
          })()}

          <section className="rsec" id="speed">
            <h2>Time to death</h2>
            <p className="lead">Age is measured from the pool's creation to the time of collapse. Deaths found from daily candles are timed to the end of that UTC day.</p>
            {v12?.speed && (
              <>
                <h3 style={{ fontSize: 18, marginBottom: 6 }}>Fast and slow collapses</h3>
                <p className="note" style={{ marginTop: 0 }}>{v12.speed.definition}</p>
                <div className="kv">
                  <Stat value={pct(v12.speed.fast.value, 1)} label={`fell 90% within ${v12.speed.cutHours} hours of their peak`} ci={`95% interval ${range(v12.speed.fast.lo, v12.speed.fast.hi)}`} n={v12.speed.fast.n} />
                  <Stat value={pct(v12.speed.slow.value, 1)} label="took longer" ci={`95% interval ${range(v12.speed.slow.lo, v12.speed.slow.hi)}`} n={v12.speed.slow.n} />
                  {v12.strictDeath?.meetsStrict && <Stat value={pct(v12.strictDeath.meetsStrict.value, 1)} label="also meet the strict test (pool under $1,000 and no $100 day in the last week)" ci={`95% interval ${range(v12.strictDeath.meetsStrict.lo, v12.strictDeath.meetsStrict.hi)}`} n={v12.strictDeath.meetsStrict.n} />}
                </div>
                {v12.speed.sensitivity?.length > 0 && (
                  <div className="tablewrap" tabIndex={0} role="region" aria-label="How the fast share depends on the cut" style={{ marginTop: 18 }}><table className="t"><thead><tr><th>If &ldquo;fast&rdquo; means within</th>{v12.speed.sensitivity.map((x: any) => <th key={x.hours} className="n">{x.hours} hours{x.hours === v12.speed.cutHours ? " (used)" : ""}</th>)}</tr></thead><tbody><tr><td>Share that is fast</td>{v12.speed.sensitivity.map((x: any) => <td key={x.hours} className="n">{pct(x.fast.value, 1)}<div className="faint small">{range(x.fast.lo, x.fast.hi)}</div></td>)}</tr></tbody></table></div>
                )}
                <p className="note">The headline depends on where the cut is drawn, so all four cuts are shown. Daily-candle deaths ({v12.speed.dailyResolvedOnly} of them) cannot be timed finer than a day.</p>
                {v12.fastCauses?.byCode && (
                  <>
                    <h3 style={{ marginTop: 28, fontSize: 18 }}>What the {int(v12.fastCauses.n)} fast collapses looked like</h3>
                    <div className="bars" style={{ marginTop: 10 }}>
                      {order.map((c) => { const x = v12.fastCauses.byCode[c]; if (!x || x.k === 0 || c === "F") return null; return <ShareRow key={c} label={CAUSE_LABEL[c]} v={x.value} lo={x.lo} hi={x.hi} max={0.85} color={colorVar(c.charAt(0))} n={x.k} />; })}
                    </div>
                    <p className="note">{v12.fastCauses.note}</p>
                  </>
                )}
                {v12.slowSummary && <p className="note">{v12.slowSummary.note}</p>}
                {v12.censoring?.byBirthMonth?.length > 0 && (
                  <details className="disclose" style={{ marginTop: 14 }}>
                    <summary>Censoring: younger tokens have had less time to be called slow</summary>
                    <p className="note">{v12.censoring.note}</p>
                    <div className="tablewrap" tabIndex={0} role="region" aria-label="Fast share by birth month"><table className="t"><thead><tr><th>Born</th><th className="n">Tokens</th><th className="n">Fast share</th><th className="n">Youngest, days</th></tr></thead><tbody>{v12.censoring.byBirthMonth.map((m: any) => <tr key={m.month}><td>{m.month}</td><td className="n">{m.n}</td><td className="n">{pct(m.fast.value, 0)}<div className="faint small">{range(m.fast.lo, m.fast.hi, 0)}</div></td><td className="n">{m.youngestAgeDays}</td></tr>)}</tbody></table></div>
                  </details>
                )}
              </>
            )}
            <h3 style={{ fontSize: 18, marginBottom: 6, marginTop: 30 }}>Lifelines: how long each cause took</h3>
            <p className="note" style={{ marginTop: 0, marginBottom: 16 }}>Each line is one cause. Read across at 50% for the age by which half of its tokens were dead. Time is measured from the pool&rsquo;s creation and drawn on a log scale.</p>
            <Lifelines cases={life} />
            <h3 style={{ marginTop: 34, fontSize: 18 }}>All tokens, by age at death</h3>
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
            <BarChart label={`Deaths by hour of day, n = ${hrsN}`} bars={r.hours.map((h, i) => ({ v: h, key: i, title: `${String(i).padStart(2, "0")}:00 UTC, ${h} deaths` }))} refLine={{ v: hrsN / 24, text: `even spread, ${(hrsN / 24).toFixed(0)} an hour` }} height={170}
              xLabels={<><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span></>} unit="deaths" />
            <p className="note">n = {hrsN} deaths timed to the minute. Busiest hour {String(hi).padStart(2, "0")}:00 UTC with {r.hours[hi]} deaths ({pct(r.hours[hi] / hrsN)}); quietest {String(lo).padStart(2, "0")}:00 with {r.hours[lo]} ({pct(r.hours[lo] / hrsN)}). The dashed line is a flat spread. {v12?.hoursTest ? `The spread is not flat (chi-square ${v12.hoursTest.chi2.toFixed(1)}, ${v12.hoursTest.df} degrees of freedom, p below 0.001); ${pct(v12.hoursTest.share16to23Utc, 0)} of deaths fall between 16:00 and 23:59 UTC. ${v12.hoursTest.note ?? ""}` : ""}</p>
          </section>

          <section className="rsec" id="market">
            <h2>Deaths in weeks when SOL fell</h2>
            <p className="lead">Do more tokens die when the market falls? {exc?.definition ?? "We compare weeks when SOL fell 10% or more against all other weeks."} This is descriptive, not causal.</p>
            {exc?.weeks?.length >= 6 ? (
              <>
                <BarChart label="Deaths per week; weeks when SOL fell 10% or more are highlighted" height={190} bars={exc.weeks.map((w: any) => ({ v: w.deaths, key: w.week, tone: w.drawdown ? "hi" : undefined, title: `Week of ${d(w.week)}: ${w.deaths} deaths, ${Math.round(w.expected)} expected` }))} bands={wkBands}
                  xLabels={<><span>{d(exc.weeks[0].week)}</span><span>Deaths per week. Orange: SOL fell 10% or more that week</span><span>{d(exc.weeks[exc.weeks.length - 1].week)}</span></>} unit="deaths" />
                <div className="kv" style={{ marginTop: 24 }}>
                  {exc.drawdown && exc.drawdown.weeks >= 2 && <Stat value={`${exc.drawdown.ratio.toFixed(2)}x`} label={`deaths relative to expected in ${exc.drawdown.weeks} SOL-drawdown weeks`} ci={exc.drawdown.lo != null && exc.drawdown.lo !== exc.drawdown.hi ? `95% interval ${exc.drawdown.lo.toFixed(2)} to ${exc.drawdown.hi.toFixed(2)}` : undefined} />}
                  {exc.other && <Stat value={`${exc.other.ratio.toFixed(2)}x`} label={`deaths relative to expected in the ${exc.other.weeks} other weeks`} ci={`95% interval ${exc.other.lo.toFixed(2)} to ${exc.other.hi.toFixed(2)}`} />}
                  {exc.deathsPerBirth && exc.drawdown?.weeks >= 2 && <Stat value={`${exc.deathsPerBirth.drawdown.toFixed(1)} vs ${exc.deathsPerBirth.other.toFixed(1)}`} label="deaths per token launched that week: drawdown weeks versus the rest" />}
                </div>
                {exc.drawdown && exc.drawdown.weeks < 2 && <p className="note">Only {exc.drawdown.weeks} week in the window had SOL fall 10% or more ({exc.drawdown.ratio.toFixed(2)}x the expected deaths), so no interval or comparison is drawn from it.</p>}
                <p className="note">{exc.caveat} The cohort contains only tokens that collapsed, so a week with more launches has more deaths; the expected count uses the previous 28 days.</p>
              </>
            ) : <Pending what="Market weeks">The cohort does not yet carry enough weekly SOL prices to compare weeks.</Pending>}
          </section>

          <section className="rsec" id="rent">
            <h2>Rent left behind</h2>
            <p className="lead">Every holder account locks a little SOL as rent, which can be recovered by closing it. This is what the dead tokens in the cohort leave in holders' wallets.</p>
            <div className="kv">
              <Stat value={int((r.leftBehind as any).rent?.accountsOpen ?? r.leftBehind.holdersAtDeath)} label={(r.leftBehind as any).rent ? `token accounts open today for these mints (${int((r.leftBehind as any).rent.emptyAccountsOpen)} empty)` : "holder accounts still open at death"} n={r.leftBehind.casesWithHolders} />
              <Stat value={`~${int((rentSol))} SOL`} label={rentIsEstimate ? "rent locked in them (estimate: holders times typical account rent)" : "rent locked in them, from the accounts' actual balances"} />
              <Stat value={`${r.dust.lastTradeAfterBreath14d} of ${r.dust.n}`} label="tokens show a trade more than 14 days after their last real trading day: bots trade dead pools" />
              <Stat value={`${r.repeatDevelopers.addresses}`} label={`developer address${r.repeatDevelopers.addresses === 1 ? "" : "es"} listed on 3 or more dead tokens (${r.repeatDevelopers.deaths} deaths)`} />
            </div>
            {(r.leftBehind as any).rentPairing && <p className="note">{(r.leftBehind as any).rentPairing}{(r.leftBehind as any).rentPerAccountSol ? ` Rent per open account: median ${(r.leftBehind as any).rentPerAccountSol.median.toFixed(5)} SOL (10th to 90th percentile ${(r.leftBehind as any).rentPerAccountSol.p10.toFixed(5)} to ${(r.leftBehind as any).rentPerAccountSol.p90.toFixed(5)}).` : ""}</p>}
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
            <p className="lead">Live token trackers started publishing on 1 December. Their headline figures describe a different population from ours, so we set the two side by side rather than treat them as rivals.</p>
            {recon?.morgue ? <Recon recon={recon} /> : recon?.rows?.length ? (
              <div className="tablewrap" tabIndex={0} role="region" aria-label="Table 3"><table className="t"><thead><tr><th>Tracker</th><th className="n">Theirs</th><th className="n">Morgue</th><th>Note</th></tr></thead><tbody>{recon.rows.map((x: any, i: number) => <tr key={i}><td>{x.tracker}</td><td className="n">{x.theirs}</td><td className="n">{x.ours}</td><td>{x.note}</td></tr>)}</tbody></table></div>
            ) : <Pending what="Reconciliation not published">The comparison file is not available right now.</Pending>}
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

const E = (x: any) => (x && typeof x.value === "number" ? `${(x.value * 100).toFixed(1)}%` : "n/a");
const EI = (x: any) => (x && typeof x.lo === "number" ? `${(x.lo * 100).toFixed(1)} to ${(x.hi * 100).toFixed(1)}%` : "");
function Recon({ recon }: { recon: any }) {
  const m = recon.morgue, pops: any[] = recon.populations ?? [], rr = m.removerRole;
  return (
    <>
      {recon.claim && <blockquote className="recon-claim"><p style={{ margin: 0 }}>{recon.claim.text}</p><p className="faint small" style={{ margin: "6px 0 0" }}>{recon.claim.source}. {recon.claim.note}</p></blockquote>}
      {pops.length > 0 && (
        <div className="tablewrap" tabIndex={0} role="region" aria-label="Populations compared"><table className="t"><thead><tr><th />{pops.map((p, i) => <th key={i}>{p.tracker}</th>)}</tr></thead>
          <tbody>{(["unit", "filter", "period", "sees"] as const).map((k) => <tr key={k}><td><b>{{ unit: "Counts", filter: "Filter", period: "Period", sees: "Sees" }[k]}</b></td>{pops.map((p, i) => <td key={i}>{p[k] ?? "n/a"}</td>)}</tr>)}</tbody></table></div>
      )}
      <div className="kv" style={{ marginTop: 24 }}>
        <Stat value={E(m.casesWithRemovalEvent)} label="of Morgue's dead tokens have any recorded liquidity removal" ci={EI(m.casesWithRemovalEvent) && `95% interval ${EI(m.casesWithRemovalEvent)}`} n={m.n} />
        {rr && <Stat value={E(rr.developer)} label="of those removals are by Coingecko's developer address" ci={`95% interval ${EI(rr.developer)}`} n={rr.n} />}
        {rr && <Stat value={E(rr.firstProvider)} label="are by the pool's first liquidity provider" ci={`95% interval ${EI(rr.firstProvider)}`} n={rr.n} />}
        {m.drainedPools?.removerIsDeveloperAddress && <Stat value={E(m.drainedPools.removerIsDeveloperAddress)} label="of fully drained pools were drained by the developer address" ci={`95% interval ${EI(m.drainedPools.removerIsDeveloperAddress)}`} n={m.drainedPools.n} />}
      </div>
      {Array.isArray(m.byOrigin) && m.byOrigin.length > 0 && (
        <div className="tablewrap" tabIndex={0} role="region" aria-label="Removals by origin" style={{ marginTop: 22 }}><table className="t"><thead><tr><th>Origin</th><th className="n">Tokens</th><th className="n">Any removal recorded</th><th className="n">Pool drained</th></tr></thead>
          <tbody>{m.byOrigin.map((o: any) => <tr key={o.origin}><td>{ORIGIN_LABEL[o.origin] ?? o.origin}</td><td className="n">{o.n}</td><td className="n">{E(o.removalEventRecorded)}<div className="faint small">{EI(o.removalEventRecorded)}</div></td><td className="n">{E(o.drained)}<div className="faint small">{EI(o.drained)}</div></td></tr>)}</tbody></table></div>
      )}
      {(recon.reading ?? []).length > 0 && <div className="prose" style={{ marginTop: 22 }}><ul>{recon.reading.map((t: string, i: number) => <li key={i}>{t}</li>)}</ul></div>}
      <p className="note">Checked {recon.checkedAt ? recon.checkedAt.slice(0, 10) : ""}. The tracker figure is quoted as published; Morgue has not audited their data.</p>
    </>
  );
}
