import Link from "next/link";
import "./home.css";
import "@/ui/atlas.css";
import { getIndex, getReport } from "@/server/data";
import { loadOptional } from "@/ui/load";
import { Lexis } from "@/components/Lexis";
import { Atlas, type AtlasCase, type AtlasRow } from "@/ui/Atlas";
import { Lookup } from "@/components/Lookup";
import { BANDS, ORIGIN_LABEL, CAUSE_LABEL, colorVar } from "@/ui/causes";
import { Stat, ShareRow, SectionHead, Attribution, Pending, CauseBadge, Button, Card, CopyButton } from "@/ui";
import { d, dtu, pct, range, usd, usdc, ageTxt, withhold, int } from "@/ui/fmt";
import type { VerdictCode } from "@/core/causes";

export const revalidate = 3600;

export default async function Home() {
  const [idx, r, validation, insight, recon] = await Promise.all([getIndex(), getReport(), loadOptional("validation.json"), loadOptional("insight.json"), loadOptional("reconciliation.json")]);
  if (!r || !idx.cases.length) return <div className="wrap hero"><h1>Morgue</h1><Pending what="The dataset has not been published yet">Run the worker and publish step to fill this page.</Pending></div>;
  const live = idx.cases.filter((c) => !c.pending);
  const cases: AtlasCase[] = live.map((c) => ({ n: c.caseNo, m: c.mint, s: withhold(c.symbol), c: c.code, p: c.p ?? 0, pr: c.profit, d: c.diedAt, a: c.ageAtDeathHours }));
  const cs = r.csmf, N = idx.cases.filter((c) => !c.pending).length;
  const sum = (k: string[], f: "value" | "lo" | "hi") => k.reduce((a, c) => a + (cs[c as VerdictCode]?.[f] ?? 0), 0);
  const rows: AtlasRow[] = BANDS.map((b) => {
    const meds = b.codes.map((c) => r.speed.ageMedianHoursByCause[c]).filter(Boolean) as { median: number; n: number }[];
    const nn = live.filter((c) => b.codes.includes(c.code)).length;
    return { k: b.k, n: nn, share: sum(b.codes, "value"), lo: sum(b.codes, "lo"), hi: sum(b.codes, "hi"), median: meds.length ? ageTxt(meds[0].median) : "n/a" };
  });
  const born = r.cohort.born, snap = d(r.snapshotAt) + ", " + dtu(r.snapshotAt).split(", ")[1];
  const sorted = [...rows].sort((a, b) => b.share - a.share);
  const first = d(Math.min(...live.map((c) => c.diedAt)), false), last = d(Math.max(...live.map((c) => c.diedAt)));
  const p: any = { ...r.profits, zeroBuyShare: r.profits.zeroBuyShare ?? (r.profits as any).zeroBuy };
  const org = r.byOrigin;
  const pf = org.find((o) => o.origin === "pumpfun"), man = org.find((o) => o.origin === "pumpswap-manual");
  const w = (o: { csmf: any }) => (o.csmf.W1?.value ?? 0) + (o.csmf.W2?.value ?? 0);
  const med = (a: number[]) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : 0; };
  /** Representative case per cause: probable, high-probability, profit closest to the cause's median. Never an extreme outlier, never a case marked excluded. */
  const ok = live.filter((c) => c.status === "probable" && (c.p ?? 0) >= 0.8 && c.profit > 0 && !(c as any).excluded && !(c as any).exclude);
  const reps = (["S", "F", "W", "P", "E", "D"] as const).map((k) => {
    const band = BANDS.find((b) => b.k === k)!;
    const pool = ok.filter((c) => band.codes.includes(c.code));
    if (!pool.length) return null;
    const m = Math.log(Math.max(1, med(pool.map((c) => c.profit))));
    return [...pool].sort((a, b) => Math.abs(Math.log(Math.max(1, a.profit)) - m) - Math.abs(Math.log(Math.max(1, b.profit)) - m))[0];
  }).filter(Boolean) as typeof live;
  const examples = reps;
  const repP = reps.find((c) => BANDS.find((b) => b.k === "P")!.codes.includes(c.code));
  // speed split: fast deaths are those within the threshold of the pool's creation
  const rs: any = (r as any).removalSummary ?? null;
  const FAST_H: number = (r as any).speedSplit?.thresholdHours ?? 24;
  const V: any = (r as any).v12 ?? null;
  const fastC = live.filter((c) => c.ageAtDeathHours < FAST_H), slowC = live.filter((c) => c.ageAtDeathHours >= FAST_H);
  const split = (list: typeof live) => BANDS.map((b) => ({ b, n: list.filter((c) => b.codes.includes(c.code)).length })).filter((x) => x.n > 0);
  const fromCodes = (m: Record<string, number> | undefined, fallback: ReturnType<typeof split>) => m ? BANDS.map((b) => ({ b, n: b.codes.reduce((a, c) => a + (m[c] ?? 0), 0) })).filter((x) => x.n > 0) : fallback;
  const fastK: number | null = V?.speed?.fast?.k ?? null, slowK: number | null = V?.speed?.slow?.k ?? null;
  const fastBy = V?.fastCauses?.byCode ? Object.fromEntries(Object.entries(V.fastCauses.byCode).map(([c, x]: any) => [c, x.k])) as Record<string, number> : undefined;
  const fastS = fromCodes(fastBy, split(fastC)), slowS = fromCodes(V?.slowSummary?.byCode, split(slowC));
  const fastN = fastS.reduce((a, x) => a + x.n, 0), slowN = slowS.reduce((a, x) => a + x.n, 0);
  const share = (list: ReturnType<typeof split>, k: string, tot: number) => (list.find((x) => x.b.k === k)?.n ?? 0) / Math.max(1, tot);
  const fastPct = V?.speed?.fast?.value ?? fastC.length / live.length, fastStamp = share(fastS, "S", fastN), fastPull = share(fastS, "W", fastN);
  const FAST_H2 = V?.speed?.cutHours ?? FAST_H;
  const fastTxt = FAST_H2 === 24 ? "within a day of their peak" : `within ${FAST_H2} hours of their peak`;
  const citation = `Morgue, "Causes of death on Solana", ${r.preliminary ? "preliminary " : ""}cohort of ${N} tokens born ${born[0]} to ${born[1]}, rules v${r.rules}, data snapshot ${snap}. Data provided by Coingecko.`;
  const vAvail = validation?.heldOut;
  const left = r.leftBehind; const rentSol: number = (left as any).rentSol ?? left.rentSolEstimate; const rentEst = (left as any).rentSol == null;
  const rentPer = rentEst && left.holdersAtDeath ? rentSol / left.holdersAtDeath : null;
  const star = examples[0] ?? live[0];
  return (
    <>
      <section className="hero">
        <div className="wrap">
          <div className="hero-top">
            <div className="hero-a">
              <h1 className="find">{pct(fastPct, 0)} of collapsed Solana tokens lost 90% of their price {fastTxt}, and only {pct(fastPull, 0)} of those were labelled liquidity removed.</h1>
              <p className="hero-sub">{rs ? <>{int(rs.labelledLiquidityRemoved.k)} of {int(rs.n)} tokens are labelled liquidity removed; {int(rs.anyRecordedRemoval.k)} ({pct(rs.anyRecordedRemoval.value, 1)}) had some liquidity removal recorded{rs.poolsEmptiedByWithdrawals ? `, and ${int(rs.poolsEmptiedByWithdrawals.k)} pools are empty today after a removal` : ""}. </> : null}<Link className="u" href="/report#reconcile">How these differ</Link></p>
              <div className="sub-links"><Link className="u" href="/report">Read the report</Link><Link className="u" href={`/case/${star.mint}`}>See a case file</Link></div>
            </div>
            <div className="hero-b">
              <p className="lede">Morgue records the most likely cause of death, the date, and which wallets took the profit, for each of {int(live.length)} notable Solana tokens that collapsed (pool under $5k, trading far below their own peak). Paste a token or a wallet to look it up.</p>
              <Lookup size="md" chips={[{ label: `${withhold(star.symbol)}, case ${star.caseNo}`, q: star.mint }, { label: "A case number", q: examples[1]?.caseNo ?? star.caseNo }]} />
            </div>
            <div className="hero-c">
          <div className="speedbars" role="group" aria-label="Cause of death by speed of death">
            <div className="sb-row">
              <div className="sb-t"><b>The {int(fastN)} that fell {fastTxt}</b><span>split by most likely cause</span></div>
              <div className="sb-bar" role="img" aria-label={`Causes of the fast collapses: ${fastS.map((x) => `${x.b.name} ${pct(x.n / fastN, 1)}`).join(", ")}`}>
                {fastS.map((x) => <div key={x.b.k} style={{ flex: `${x.n} 0 0`, background: x.b.k === "U" ? "var(--bg)" : colorVar(x.b.k), boxShadow: x.b.k === "U" ? "inset 0 0 0 1.5px var(--c-U)" : undefined }} title={`${x.b.name}: ${x.n} (${pct(x.n / fastN, 1)})`}>{x.b.k === "S" && x.n / fastN >= 0.3 && <span>{x.b.name} {pct(x.n / fastN, 0)}</span>}</div>)}
              </div>
            </div>
            <ul className="sb-vals">{fastS.filter((x) => x.b.k !== "S").map((x) => <li key={x.b.k}><i style={{ background: x.b.k === "U" ? "var(--bg)" : colorVar(x.b.k), boxShadow: x.b.k === "U" ? "inset 0 0 0 1.5px var(--c-U)" : undefined }} />{x.b.name} <b>{pct(x.n / fastN, 1)}</b></li>)}</ul>
            <p className="sb-note"><b>The other {int(slowN)} ({pct(slowN / (fastN + slowN), 0)}) were slow</b>: no 90% fall within {V?.speed?.cutHours ?? 24} hours of the peak. They carry the slow-fall pattern by definition and no cause is assigned to them, so they are not drawn as a bar.</p>
            <p className="sb-note">Drawn to scale. These are patterns of selling, not proven causes. <Link className="u" href="/report#causes">How causes are scored</Link>.</p>
          </div>
            </div>
          </div>
          <Atlas cases={cases} rows={rows} title={`${int(live.length)} notable tokens that collapsed, placed by date of collapse and cause`} calloutMint={repP?.mint}
            foot={`${r.preliminary ? "Preliminary cohort. " : ""}Tokens created ${born[0]} to ${born[1]}; deaths ${first} to ${last}. Hollow dots are undetermined.`} />
          <Attribution>Pool, price and trader data</Attribution>
        </div>
      </section>

      <section className="s" id="picture">
        <div className="wrap">
          <SectionHead eyebrow="The whole cohort" title={`${int(live.length)} tokens, from pool opening to death`} lead="Each line starts the day a pool opened and ends at a dot on the day it died. The higher the dot, the longer it lived. Colour is the rule-based cause pattern." />
          <Lexis cases={live.filter((c) => c.bornAt && c.diedAt && c.ageAtDeathHours).map((c) => ({ born: c.bornAt as number, died: c.diedAt as number, h: c.ageAtDeathHours as number, code: c.code }))} />
        </div>
      </section>

      <section className="s" id="findings">
        <div className="wrap">
          <SectionHead eyebrow="Headline findings" title={`What ${N} dead tokens show`} lead={`Every share below comes from the published dataset, with n and a 95% interval. ${r.preliminary ? "This is the preliminary cohort; the full run will replace these numbers and the method will not change." : ""}`} />
          <div className="finding">
            <div>
              <span className="eyebrow">Cause of death</span>
              <h3>{pct(sorted[0].share, 0)} of dead tokens were {BANDS.find((b) => b.k === sorted[0].k)!.name.toLowerCase()}; {pct(sorted[1].share, 0)} were {BANDS.find((b) => b.k === sorted[1].k)!.name.toLowerCase()}</h3>
              <p className="why">Each token gets a rule score for every cause. A share is the sum of those scores across the cohort, so a token that is 90% one cause and 10% another counts that way.</p>
              <p className="how">n = {N}. Bars show the estimate; whiskers show the 95% bootstrap interval from 2,000 resamples. <Link className="u" href="/report#causes">Full table</Link>.</p>
            </div>
            <div className="bars">
              {(["F", "S", "W1", "E", "P", "D", "W2", "U"] as VerdictCode[]).map((c) => (
                <ShareRow key={c} label={CAUSE_LABEL[c]} v={cs[c].value} lo={cs[c].lo} hi={cs[c].hi} max={Math.max(0.5, sorted[0].share * 1.15)} color={colorVar(c === "U" ? "U" : c.charAt(0))} />
              ))}
            </div>
          </div>
          <div className="finding">
            <div>
              <span className="eyebrow">Speed</span>
              <h3>{pct(fastPct, 0)} fell 90% {fastTxt}</h3>
              <p className="why">{int(fastN)} of {N} collapsed tokens lost 90% of their price within {V?.speed?.cutHours ?? 24} hours of their peak{V?.speed?.fast ? ` (95% interval ${range(V.speed.fast.lo, V.speed.fast.hi, 0)})` : ""}. Stampedes take hours, fades take days. The cut matters: at 12 hours the share is lower, at 48 hours higher, and the report shows all four.</p>
              <p className="how">Bars: age at collapse, from the pool's creation to the time of death.</p>
            </div>
            <div className="bars">
              {r.speed.ageBuckets.map((b) => { const mx = Math.max(...r.speed.ageBuckets.map((x) => x.n)); return (
                <div className="brow" key={b.label}><div className="lab">{b.label}</div><div className="tr" aria-hidden="true"><div className="fill" style={{ width: `${(b.n / mx) * 100}%`, ["--cc" as string]: "var(--ink3)" }} /></div><div className="val">{b.n} <small>tokens</small></div></div>); })}
            </div>
          </div>
        </div>
      </section>

      <section className="s" id="profit">
        <div className="wrap">
          <SectionHead eyebrow="Who took the profit" title="Wallets with no purchase on record took the biggest identifiable slice" lead={<>Among each token's 50 most profitable wallets, as Coingecko ranks them, {usdc(p.profit)} was realized across {N} tokens. &ldquo;No purchase recorded&rdquo; means Coingecko's data shows no buy by that wallet; it may have received the tokens another way. It is not a claim about who the wallet is.</>} />
          {insight?.launchSlotOrTransferProfit?.sentence && <p className="find2">{insight.launchSlotOrTransferProfit.sentence} <Link className="u" href="/report#supply">How this was measured</Link></p>}
          <div className="split" style={{ alignItems: "start" }}>
            <div>
              <div className="stack" style={{ height: 40, marginTop: 0 }} role="img" aria-label="Share of realized profit">
                <div style={{ flex: p.zeroBuyShare.value, background: "var(--c-P)" }} /><div style={{ flex: p.earlyShare.value, background: "var(--c-E)" }} /><div style={{ flex: p.developerShare.value, background: "var(--c-D)" }} /><div style={{ flex: Math.max(0.01, 1 - p.zeroBuyShare.value - p.earlyShare.value - p.developerShare.value), background: "var(--line)" }} />
              </div>
              <div className="bars" style={{ marginTop: 20 }}>
                <ShareRow label="No purchase recorded by Coingecko" v={p.zeroBuyShare.value} lo={p.zeroBuyShare.lo} hi={p.zeroBuyShare.hi} max={0.35} color="var(--c-P)" />
                <ShareRow label="Early buyers" sub="average buy under a tenth of the peak price" v={p.earlyShare.value} lo={p.earlyShare.lo} hi={p.earlyShare.hi} max={0.35} color="var(--c-E)" />
                <ShareRow label="Listed developer address" v={p.developerShare.value} lo={p.developerShare.lo} hi={p.developerShare.hi} max={0.35} color="var(--c-D)" />
              </div>
              <p className="note">Share of realized profit, n = {N} tokens. The rest went to other top-50 wallets.</p>
            </div>
            <div className="stat-row" style={{ gridTemplateColumns: "1fr 1fr" }}>
              <Stat value={`$${Math.round(p.backPer100.value)}`} label="back for each $100 the top-50 wallets put in. Winners only, so not an average return" ci={`95% interval $${Math.round(p.backPer100.lo)} to $${Math.round(p.backPer100.hi)}`} n={N} />
              <Stat value={pct(p.roundTripIn / p.moneyIn, 0)} label="of money in came from round-trip wallets, which look like volume bots" n={p.roundTripCases} />
            </div>
          </div>
          <p style={{ marginTop: 24 }}><Link className="btn alt" href="/report#profit">Read the profit analysis</Link></p>
        </div>
      </section>

      <section className="s" id="origin">
        <div className="wrap">
          <SectionHead eyebrow="By origin" title="How a token was launched changes how it dies" lead={pf && man ? `Liquidity was removed in ${pct(w(pf))} of pump.fun graduates and ${pct(w(man))} of pools made by hand on PumpSwap, so they are reported apart.` : undefined} />
          <div className="keys"><span><i style={{ background: "var(--c-F)" }} />Slow fall</span><span><i style={{ background: "var(--c-S)" }} />Fast fall</span><span><i style={{ background: "var(--c-W)" }} />Liquidity removed</span><span><i style={{ background: "var(--line)" }} />Other causes</span></div>
          <div style={{ maxWidth: 820 }}>
            {org.map((o) => { const F = o.csmf.F.value, S = o.csmf.S.value, W = w(o), O = Math.max(0, 1 - F - S - W), small = o.n < 20; return (
              <div className="originrow" key={o.origin}>
                <div className="top"><span><b>{ORIGIN_LABEL[o.origin]}</b> <span className="faint">n = {o.n}{small ? ", too few to judge" : ""}</span></span><span><b>{pct(W)}</b> <span className="faint">liquidity removed</span></span></div>
                <div className="stack" role="img" aria-label={`${ORIGIN_LABEL[o.origin]}: faded ${pct(F, 0)}, stampede ${pct(S, 0)}, liquidity removed ${pct(W, 0)}, other ${pct(O, 0)}`}>
                  <div style={{ flex: F, background: "var(--c-F)" }} /><div style={{ flex: S, background: "var(--c-S)" }} /><div style={{ flex: W, background: "var(--c-W)" }} /><div style={{ flex: O, background: "var(--line)" }} />
                </div>
              </div>); })}
          </div>
          <p className="note">Each bar is 100% of a group. Groups under 20 tokens are shown faded and are not interpreted.</p>
        </div>
      </section>

      <section className="s" id="cases">
        <div className="wrap">
          <div className="split">
            <div>
              <SectionHead eyebrow="Case files" title="Every token gets a case file" lead="The file shows the price at the moment of collapse, the wallets that sold into it, and a checklist of evidence. Each line says what we saw and which Coingecko data it came from." />
              <p><Button href="/cases" variant="alt">Browse all {live.length} case files</Button></p>
            </div>
            <div className="caselist">
              {examples.map((c) => (
                <Link key={c.mint} href={`/case/${c.mint}`}>
                  <span className="sym">{withhold(c.symbol)}<small>Case {c.caseNo}</small></span>
                  <CauseBadge code={c.code} />
                  <span className="dt">{d(c.diedAt)}</span>
                </Link>))}
            </div>
          </div>
        </div>
      </section>

      <section className="s" id="wallet">
        <div className="wrap">
          <div className="split">
            <div>
              <SectionHead eyebrow="Wallet check" title="Close dead tokens, keep the rent" lead="Every token account on Solana locks a small amount of SOL as rent. When a token is dead and you close its account, that SOL returns to your wallet." />
              <ul className="ticks">
                {["Read-only until you choose. Pasting an address never asks for a signature.", "The amount comes from each account's real balance, not a fixed estimate.", "You approve every transaction in your own wallet. Nothing is custodial, and Morgue takes no fee."].map((t) => (
                  <li key={t}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg><span>{t}</span></li>))}
              </ul>
              <p style={{ marginTop: 22 }}><Button href="/wallet">Check a wallet</Button> <Button href="/register" variant="ghost">Burial register</Button></p>
            </div>
            <Card>
              <span className="eyebrow">Left behind in this cohort</span>
              <div className="stat-row" style={{ gridTemplateColumns: "1fr 1fr" }}>
                <Stat value={int(left.holdersAtDeath)} label="holder accounts still open when the tokens died" n={left.casesWithHolders} />
                <Stat value={`~${int(rentSol)} SOL`} label={rentEst ? "rent locked in them, an estimate" : "rent locked in them"} />
              </div>
              <p className="note">{rentEst ? <>Estimate: holder accounts{rentPer ? ` multiplied by about ${rentPer.toFixed(5)} SOL of rent per account` : ""}. A real wallet check uses each account's actual balance.</> : "Read from the accounts' actual balances."}</p>
            </Card>
          </div>
        </div>
      </section>

      <section className="s" id="validation">
        <div className="wrap">
          <SectionHead eyebrow="Validation" title="Checked, and where it fails" lead="A cause is a model's call. We test it against cited public cases, against clearly alive tokens, and with a blind audit by three AI agents. The misses are published first." />
          {validation?.blindAudit ? (() => { const au = validation.blindAudit; const ma = au.overall?.majorityAgreement; return (
            <div className="val-grid">
              <Card><span className="eyebrow">Blind audit, three AI agents</span><p className="vt"><b>{pct(ma.value, 0)}</b> of {au.deadCasesScored} dead cases: the auditors&rsquo; majority named the same cause as the classifier (95% interval {(ma.lo * 100).toFixed(0)} to {(ma.hi * 100).toFixed(0)}%). They agree with each other at kappa {au.fleissKappaDeadCauseOnly ? Number(au.fleissKappaDeadCauseOnly.kappa).toFixed(2) : "n/a"}.</p></Card>
              <Card><span className="eyebrow">Where it is weak</span><p className="vt"><b>{au.controls.majorityCalledDead} of {au.controls.n}</b> alive controls were called dead by the auditors, and they rejected most &ldquo;early buyers&rdquo; and &ldquo;other-wallet liquidity&rdquo; calls. The misses are published first.</p></Card>
              {vAvail && <Card><span className="eyebrow">Cited public cases</span><p className="vt"><b>{validation.heldOut.hits ?? 0} of {validation.heldOut.n}</b> held-out cases matched. Too few to put a rate on, so we do not quote a kappa.</p></Card>}
            </div>); })() : vAvail ? (
            <div className="val-grid"><Card><span className="eyebrow">Cited public cases</span><p className="vt"><b>{validation.heldOut.hits ?? 0} of {validation.heldOut.n}</b> held-out cases matched. Too few to put a rate on, so we do not quote a kappa.</p></Card></div>
          ) : (
            <Pending what="Held-out scores are not in yet">The rules and the split are pre-registered. Until the run is published we show no accuracy figure.</Pending>
          )}
          <p style={{ marginTop: 22 }}><Button href="/validation" variant="alt">See the validation page</Button></p>
        </div>
      </section>

      <section className="s" id="api">
        <div className="wrap">
          <div className="split">
            <SectionHead eyebrow="For apps" title="A death record for any token, over an API" lead="Wallets and tax tools ask for one mint address and get the date of death, the most likely cause with its rule score, the evidence, and the top wallets. Responses carry the rules version so a number can be traced." />
            <div className="code" tabIndex={0} aria-label="Example API request and abridged response">{`GET /api/v1/death/${star.mint}\n\n{\n  "caseNo": "${star.caseNo}",\n  "symbol": "${withhold(star.symbol)}",\n  "code": "${star.code}",\n  "status": "${star.status}",\n  "p": ${star.p},\n  "diedAt": ${star.diedAt},\n  "rules": "${star.rules}",\n  ...\n}`}</div>
          </div>
          <p style={{ marginTop: 22 }}><Button href="/api" variant="alt">Read the API docs</Button></p>
          <p className="note">Abridged specimen of a real case; the full response also carries indicators and the top wallets.</p>
        </div>
      </section>

      <section className="s" id="method">
        <div className="wrap">
          <SectionHead eyebrow="Method" title="How a cause is decided" lead="Four steps, the same for every token. Each ends in something you can check on the case file." />
          <div className="steps">
            <div><h3>Find the token</h3><p>Pools created on PumpSwap and Meteora DAMM v2 are listed day by day from Coingecko's onchain API. Only tokens where real money went in are kept.</p></div>
            <div><h3>Confirm it is dead</h3><p>Dead means almost nothing left in the pool and no real trading since; the exact thresholds are on the method page. Side pools of living tokens do not count.</p></div>
            <div><h3>Read the evidence</h3><p>Twelve indicators from candles, liquidity events, top traders and trades. Each one is met, not met, or not applicable.</p></div>
            <div><h3>Score the causes</h3><p>The indicators give each cause a probability. If none reaches the bar the verdict is undetermined, and we say so.</p></div>
          </div>
          <div className="cite" id="cite">
            <p><b>Cite this.</b> {citation}</p>
            <CopyButton text={citation} />
          </div>
          <p style={{ marginTop: 22 }}><Button href="/method" variant="alt">Read the full method</Button> <Button href="/report" variant="ghost">Read the report</Button></p>
        </div>
      </section>
    </>
  );
}
