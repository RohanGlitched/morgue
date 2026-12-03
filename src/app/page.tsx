import Link from "next/link";
import "./home.css";
import "@/ui/atlas.css";
import { getIndex, getReport } from "@/server/data";
import { loadOptional } from "@/ui/load";
import { Atlas, type AtlasCase, type AtlasRow } from "@/ui/Atlas";
import { Lookup } from "@/components/Lookup";
import { BANDS, ORIGIN_LABEL, CAUSE_LABEL, colorVar } from "@/ui/causes";
import { Stat, ShareRow, SectionHead, Attribution, Pending, CauseBadge, Button, Card, CopyButton } from "@/ui";
import { d, dtu, pct, range, usd, usdc, ageTxt, withhold, int } from "@/ui/fmt";
import type { VerdictCode } from "@/core/causes";

export const revalidate = 3600;

export default async function Home() {
  const [idx, r, validation] = await Promise.all([getIndex(), getReport(), loadOptional("validation.json")]);
  if (!r || !idx.cases.length) return <div className="wrap hero"><h1>Morgue</h1><Pending what="The dataset has not been published yet">Run the worker and publish step to fill this page.</Pending></div>;
  const live = idx.cases.filter((c) => !c.pending);
  const cases: AtlasCase[] = live.map((c) => ({ n: c.caseNo, m: c.mint, s: withhold(c.symbol), c: c.code, p: c.p ?? 0, pr: c.profit, d: c.diedAt, a: c.ageAtDeathHours }));
  const cs = r.csmf, N = r.n.admitted;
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
  const examples = [...live].filter((c) => c.status === "probable").sort((a, b) => b.profit - a.profit).slice(0, 5);
  const citation = `Morgue, "Causes of death on Solana", ${r.preliminary ? "preliminary " : ""}cohort of ${N} tokens born ${born[0]} to ${born[1]}, rules v${r.rules}, data snapshot ${snap} UTC. Data provided by Coingecko.`;
  const vAvail = validation?.heldOut;
  const left = r.leftBehind; const rentSol: number = (left as any).rentSol ?? left.rentSolEstimate; const rentEst = (left as any).rentSol == null;
  const rentPer = rentEst && left.holdersAtDeath ? rentSol / left.holdersAtDeath : null;
  const star = examples[0];
  return (
    <>
      <section className="hero">
        <div className="wrap">
          <div className="hero-top">
            <div>
              <h1>Every dead Solana token, and how it died</h1>
              <div className="sub-links sl-d"><Link className="u" href="/report">Read the report</Link><Link className="u" href={`/case/${star.mint}`}>See a case file</Link></div>
            </div>
            <div>
              <p className="lede">For each notable token that went to zero, Morgue records the most likely cause, the date, and which wallets took the profit. Paste a token or a wallet to look it up.</p>
              <Lookup size="md" chips={[{ label: `${withhold(star.symbol)}, case ${star.caseNo}`, q: star.mint }, { label: "A case number", q: examples[1]?.caseNo ?? star.caseNo }]} />
              <div className="sub-links sl-m"><Link className="u" href="/report">Read the report</Link><Link className="u" href={`/case/${star.mint}`}>See a case file</Link></div>
            </div>
          </div>
          <Atlas cases={cases} rows={rows} title={`${live.length} notable tokens that went to zero, placed by date of death and cause`}
            foot={`${r.preliminary ? "Preliminary cohort. " : ""}Tokens created ${born[0]} to ${born[1]}; deaths ${first} to ${last}. Hollow dots are undetermined.`} />
          <Attribution>Pool, price and trader data</Attribution>
        </div>
      </section>

      <section className="s" id="findings">
        <div className="wrap">
          <SectionHead eyebrow="Headline findings" title={`What ${N} dead tokens show`} lead={`Every share below comes from the published dataset, with n and a 95% interval. ${r.preliminary ? "This is the preliminary cohort; the full run will replace these numbers and the method will not change." : ""}`} />
          <div className="finding">
            <div>
              <span className="eyebrow">Cause of death</span>
              <h3>{pct(sorted[0].share, 0)} of dead tokens were {BANDS.find((b) => b.k === sorted[0].k)!.name.toLowerCase()}; {pct(sorted[1].share, 0)} were {BANDS.find((b) => b.k === sorted[1].k)!.name.toLowerCase()}</h3>
              <p className="why">Each token gets a probability for every cause. A share is the sum of those probabilities across the cohort, so a token that is 90% one cause and 10% another counts that way.</p>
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
              <h3>{pct(r.speed.ageBuckets.filter((b) => /Under 1 hour|1 to 24/.test(b.label)).reduce((a, b) => a + b.n, 0) / N, 0)} died within a day of launch</h3>
              <p className="why">{r.speed.ageBuckets.filter((b) => /Under 1 hour|1 to 24/.test(b.label)).reduce((a, b) => a + b.n, 0)} of {N} tokens were less than a day old when they collapsed. Stampedes take hours, fades take days.</p>
              <p className="how">Age at the collapse, from the pool's creation to the time of death.</p>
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
              <Stat value={`$${Math.round(p.backPer100.value)}`} label="paid out per $100 put in, across top-50 wallets" ci={`95% interval $${Math.round(p.backPer100.lo)} to $${Math.round(p.backPer100.hi)}`} n={N} />
              <Stat value={pct(p.roundTripIn / p.moneyIn, 0)} label="of money in came from round-trip wallets, which look like volume bots" n={p.roundTripCases} />
            </div>
          </div>
          <p style={{ marginTop: 24 }}><Link className="btn alt" href="/report#profit">Read the profit analysis</Link></p>
        </div>
      </section>

      <section className="s" id="origin">
        <div className="wrap">
          <SectionHead eyebrow="By origin" title="How a token was launched changes how it dies" lead={pf && man ? `Liquidity was pulled in ${pct(w(pf))} of pump.fun graduates and ${pct(w(man))} of pools made by hand on PumpSwap, so they are reported apart.` : undefined} />
          <div className="keys"><span><i style={{ background: "var(--c-F)" }} />Faded</span><span><i style={{ background: "var(--c-S)" }} />Stampede</span><span><i style={{ background: "var(--c-W)" }} />Liquidity pulled</span><span><i style={{ background: "var(--line)" }} />Other causes</span></div>
          <div style={{ maxWidth: 820 }}>
            {org.map((o) => { const F = o.csmf.F.value, S = o.csmf.S.value, W = w(o), O = Math.max(0, 1 - F - S - W), small = o.n < 20; return (
              <div className="originrow" key={o.origin}>
                <div className="top"><span><b>{ORIGIN_LABEL[o.origin]}</b> <span className="faint">n = {o.n}{small ? ", too few to judge" : ""}</span></span><span><b>{pct(W)}</b> <span className="faint">liquidity pulled</span></span></div>
                <div className="stack" role="img" aria-label={`${ORIGIN_LABEL[o.origin]}: faded ${pct(F, 0)}, stampede ${pct(S, 0)}, liquidity pulled ${pct(W, 0)}, other ${pct(O, 0)}`}>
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
          <SectionHead eyebrow="Validation" title="Checked against cases a person has read" lead="A cause is a model's call. We test it against cited public cases whose cause a source has already described, and publish the misses first." />
          {vAvail ? (
            <div className="val-grid">
              {validation.heldOut?.n != null && <Stat value={validation.heldOut.n} label="held-out cases, scored once" />}
              {validation.heldOut?.agreementRate != null && <Stat value={pct(validation.heldOut.agreementRate, 0)} label="of verdicts match the gold label" n={validation.heldOut.n} />}
              {validation.heldOut?.kappa?.value != null && <Stat value={Number(validation.heldOut.kappa.value).toFixed(2)} label="agreement with the gold labels (kappa)" ci={`95% interval ${validation.heldOut.kappa.lo.toFixed(2)} to ${validation.heldOut.kappa.hi.toFixed(2)}`} />}
            </div>
          ) : (
            <Pending what="Held-out scores are not in yet">The rules and the split are pre-registered, and the held-out cases are scored once. Until that run is published we show no accuracy figure.</Pending>
          )}
          <p style={{ marginTop: 22 }}><Button href="/validation" variant="alt">See the validation page</Button></p>
        </div>
      </section>

      <section className="s" id="api">
        <div className="wrap">
          <div className="split">
            <SectionHead eyebrow="For apps" title="A death record for any token, over an API" lead="Wallets and tax tools ask for one mint address and get the date of death, the probable cause with its probability, the evidence, and the top wallets. Responses carry the rules version so a number can be traced." />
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
