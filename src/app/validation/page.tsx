import Link from "next/link";
import type { Metadata } from "next";
import { loadOptional } from "@/ui/load";
import { getIndex } from "@/server/data";
import type { VerdictCode } from "@/core/causes";
import { Stat, Pending, CauseBadge, Attribution } from "@/ui";
import { pct, int, withhold } from "@/ui/fmt";
import "../report/report.css";
import "../method/method.css";

export const revalidate = 3600;
export const metadata: Metadata = { title: "Validation: testing the verdicts", description: "Misses first: cited public cases, alive controls, and a blind audit by three AI agents, with intervals and limits." };

const TOC = [["why", "Why validate"], ["misses", "Misses first"], ["audit", "Blind audit"], ["percause", "Per cause"], ["controls", "Alive controls"], ["gold", "Cited public cases"], ["matrix", "Confusion"], ["recall", "Is the cohort complete?"], ["spot", "On-chain spot check"], ["limits", "Honest limits"]];

type Est = { value?: number; lo?: number; hi?: number; n?: number } | number | null | undefined;
const val = (x: Est): number | null => (typeof x === "number" ? x : x && typeof (x as any).value === "number" ? (x as any).value : x && typeof (x as any).kappa === "number" ? (x as any).kappa : null);
const lo = (x: Est): number | null => (x && typeof x === "object" && typeof x.lo === "number" ? x.lo : null);
const hi = (x: Est): number | null => (x && typeof x === "object" && typeof x.hi === "number" ? x.hi : null);
const ci = (x: Est, dp = 0) => (lo(x) != null && hi(x) != null ? `95% interval ${(lo(x)! * 100).toFixed(dp)} to ${(hi(x)! * 100).toFixed(dp)}%` : undefined);
const ciText = (x: Est) => (lo(x) != null && hi(x) != null ? `${(lo(x)! * 100).toFixed(0)} to ${(hi(x)! * 100).toFixed(0)}%` : "");
const pc = (x: Est, dp = 0) => (val(x) != null ? pct(val(x)!, dp) : "n/a");
const codeOf = (c: any): VerdictCode | null => (typeof c === "string" && ["W1", "W2", "P", "D", "E", "S", "F", "U"].includes(c) ? (c as VerdictCode) : null);
const short = (m: string) => `${m.slice(0, 4)}…${m.slice(-4)}`;
/** A label that can be a cause code, ALIVE, or NO_MAJORITY. */
function Lab({ code }: { code: any }) {
  const c = codeOf(code);
  if (c) return <CauseBadge code={c} />;
  if (code === "ALIVE") return <span className="faint">Alive</span>;
  if (code === "NO_MAJORITY") return <span className="faint">No majority</span>;
  return <span className="faint">{String(code ?? "n/a")}</span>;
}
/** Kappa with n this small is not an estimate. */
const kappaOk = (n?: number) => n != null && n >= 10;
const outcomeName: Record<string, string> = { miss: "Wrong cause", undetermined: "Left undetermined", hit: "Match", soft: "Near match", "soft hit": "Near match" };

export default async function Validation() {
  const [v, idx, revived] = await Promise.all([loadOptional("validation.json"), getIndex().catch(() => null), loadOptional("revived.json")]);
  const byMint = new Map<string, { symbol: string; caseNo: string }>();
  for (const c of idx?.cases ?? []) byMint.set(c.mint, { symbol: withhold(c.symbol), caseNo: c.caseNo });
  const ref = (m: string, fallback?: string) => { const x = byMint.get(m); return x ? <Link className="u" prefetch={false} href={`/case/${m}`}>{`${x.symbol} (case ${x.caseNo})`}</Link> : <span title="Outside the cohort, so there is no case file">{fallback ?? short(m)}</span>; };

  const h = v?.heldOut ?? null;
  const dev = v?.dev ?? null;
  const setB = v?.setB ?? null;
  const au = v?.blindAudit ?? null;
  const rows = (x: any) => (Array.isArray(x?.rows) ? x.rows : []);
  const scored = (r: any) => r.outcome && r.outcome !== "not scored" && r.eligible !== false;
  const isMiss = (r: any) => scored(r) && r.outcome !== "hit";
  const goldMisses = [
    ...rows(h).filter(isMiss).map((r: any) => ({ set: "Held-out", mint: r.mint, sym: r.symbol, gold: r.public_code, got: r.rules_code, outcome: r.outcome, src: r.source_urls ?? [], note: r.caseNote ?? r.public_cause })),
    ...rows(setB?.deadCandidates).filter(isMiss).map((r: any) => ({ set: "Set B", mint: r.mint, sym: r.symbol, gold: r.publicCode, got: r.rulesCode, outcome: r.outcome, src: r.sources ?? [], note: r.reason !== "Eligible" ? r.reason : undefined })),
    ...rows(dev).filter(isMiss).map((r: any) => ({ set: "Development", mint: r.mint, sym: r.symbol, gold: r.public_code, got: r.rules_code, outcome: r.outcome, src: r.source_urls ?? [], note: r.caseNote ?? r.public_cause })),
  ];
  const goldScored = [...rows(h), ...rows(dev), ...rows(setB?.deadCandidates)].filter(scored);
  const goldHits = goldScored.filter((r: any) => r.outcome === "hit").length;
  const auMisses: any[] = (au?.missesFirst ?? []).filter((m: any) => !m.control);
  const auCtl: any[] = au?.controls?.calledDeadList ?? [];
  const ctlStrict = auCtl.filter((m) => { const c: Record<string, number> = {}; (m.auditors as string[]).forEach((a) => { if (a !== "ALIVE") c[a] = (c[a] ?? 0) + 1; }); return Object.values(c).some((n) => n >= 2); }).length;
  const pairs: { pair: string; n: number }[] = au?.confusionClassifierToAuditorMajority ?? [];
  const labs = (au?.perCause ?? []) as any[];
  const kappaAll = au?.fleissKappaAllLabels, kappaDead = au?.fleissKappaDeadCauseOnly;

  const conf = h?.confusion ?? null;
  let labels: string[] | null = null, matrix: number[][] | null = null;
  if (conf && typeof conf === "object") {
    if (conf.matrix && conf.labels) { labels = conf.labels; matrix = conf.matrix; }
    else { const rk = Object.keys(conf); const all = Array.from(new Set([...rk, ...rk.flatMap((k) => Object.keys(conf[k] ?? {}))])); if (all.length) { labels = all; matrix = all.map((a) => all.map((b) => Number(conf[a]?.[b] ?? 0))); } }
  }
  const near = v?.nearMissControls ?? setB?.nearMissControls ?? null;
  const nearList: any[] = Array.isArray(near?.falsePositivesListedFirst) ? near.falsePositivesListedFirst : [];
  const av12 = v?.auditV12 ?? null, g12 = v?.v12OnGold ?? null;
  const ver = v?.version ?? v?.rules;

  return (
    <div className="wrap">
      <header className="page-head">
        <span className="eyebrow">Validation{ver ? ` · rules v${ver}` : ""}</span>
        <h1>Where the verdicts are wrong</h1>
        <p className="lede">A cause of death is a model&rsquo;s call, so we test it three ways: against cited public cases, against tokens that are clearly still alive, and against a blind audit by three AI agents. The misses come first.</p>
        <div className="meta"><span className="chip static">The blind auditors are AI agents, not people</span>{au && <span className="chip static">{au.casesScored} cases audited</span>}</div>
      </header>
      <div className="layout-toc" style={{ marginTop: 28 }}>
        <nav className="toc" aria-label="On this page"><h2>On this page</h2>{TOC.map(([id, l]) => <a key={id} href={`#${id}`}>{l}</a>)}</nav>
        <div>
          <section className="rsec" id="why">
            <h2>Why validate, and what each check can say</h2>
            {near && val(near.falsePositiveRate) != null && (
              <div className="callbox" style={{ marginBottom: 22 }}>
                <h3>The main caveat: the death test is loose near its edge</h3>
                <p>We assembled {near.n} tokens that sit just inside the death screen (under $5,000 in the pool) but still trade. The collapse test called <b>{near.falsePositives} of {near.n} ({pc(near.falsePositiveRate)}, {ci(near.falsePositiveRate)})</b> collapsed. So a token with a thin pool that still trades can be counted here. {near.note ?? ""}</p>
                {nearList.length > 0 && <details className="disclose" style={{ marginTop: 10 }}><summary>The {nearList.length} near-miss tokens flagged collapsed</summary><div className="tablewrap" tabIndex={0} role="region" aria-label="Near-miss controls flagged"><table className="t"><thead><tr><th>Token</th><th>Stage</th><th className="n">Pool now</th></tr></thead><tbody>{nearList.map((x, i) => <tr key={x.mint ?? i}><td><a className="u" href={`https://solscan.io/token/${x.mint}`} target="_blank" rel="noopener">{withhold(x.name ?? short(x.mint))}</a></td><td>{x.stage}</td><td className="n">{typeof x.reserveNowUsd === "number" ? `$${Math.round(x.reserveNowUsd).toLocaleString("en-US")}` : "n/a"}</td></tr>)}</tbody></table></div></details>}
              </div>
            )}
            <div className="stat-row">
              {au && <Stat value={pc(au.overall?.majorityAgreement)} label="of dead cases: the AI auditors' majority names the same cause as the classifier" ci={ci(au.overall?.majorityAgreement)} n={au.overall?.majorityAgreement?.n ?? au.deadCasesScored} />}
              {au?.controls && <Stat value={`${ctlStrict} of ${au.controls.n}`} label={`alive controls where the auditors agreed on one dead label (${au.controls.majorityCalledDead} of ${au.controls.n} had two or more auditors say "not alive", with no agreed label)`} />}
              {setB?.aliveControls && <Stat value={`${setB.aliveControls.flaggedDead} of ${setB.aliveControls.n}`} label="clearly alive tokens the classifier itself flagged dead" ci={ci(setB.aliveControls.falsePositiveRate)} />}
              {h && <Stat value={pc(h.agreement)} label="held-out cited public cases the verdict matched" ci={ci(h.agreement)} n={h.n} />}
            </div>
            <div className="prose" style={{ marginTop: 22 }}>
              <p><b>None of these is ground truth.</b> A public account of a rug is itself an interpretation, the cited set is tiny, and the auditors read the same Coingecko evidence the classifier read. Agreement shows the rules are readable and consistent; disagreement shows where they are not. The cohort-wide shares in the report are sums of probabilities, which are less sensitive to one wrong call than any single verdict.</p>
              <p>Where a number is not yet available this page says so and shows nothing in its place.</p>
            </div>
          </section>

          <section className="rsec" id="misses">
            <h2>Misses first</h2>
            {v ? (
              <>
                <p className="lead">{goldMisses.length} of the {goldScored.length} scored cited public cases were wrong or left undetermined; {goldHits} matched. In the blind audit, {auMisses.length} of {au?.deadCasesScored ?? "the"} dead cases drew a majority that disagreed with the classifier.</p>
                {goldMisses.length ? (
                  <div className="tablewrap" tabIndex={0} role="region" aria-label="Misses against cited public cases"><table className="t"><thead><tr><th>Case</th><th>Set</th><th>Public account says</th><th>Morgue said</th><th>Why it matters</th></tr></thead>
                    <tbody>{goldMisses.map((m, i) => <tr key={m.mint ?? i}><td>{m.mint ? ref(m.mint, withhold(m.sym ?? short(m.mint))) : withhold(m.sym ?? "n/a")}</td><td>{m.set}</td><td><Lab code={m.gold} /></td><td><Lab code={m.got} /><div className="faint small">{outcomeName[m.outcome] ?? m.outcome}</div></td><td className="small">{m.note ? <>{m.note} </> : null}{(m.src as string[]).slice(0, 2).map((u, k) => <a key={k} className="u" href={u} target="_blank" rel="noopener">Source {k + 1}</a>)}</td></tr>)}</tbody></table></div>
                ) : <Pending what="No gold misses listed">Either every scorable cited case matched, or the gold run has not published rows.</Pending>}
                {auMisses.length > 0 && (
                  <details className="disclose" style={{ marginTop: 22 }}>
                    <summary>Blind audit: the {auMisses.length} dead cases where the AI majority disagreed with the preregistered v1.1 classifier</summary>
                    <p className="note" style={{ marginTop: 0 }}>The audit was run on v1.1 labels, so the classifier column shows v1.1. Under v1.2 agreement is about the same (see the post hoc note below).</p>
                    <div className="tablewrap" tabIndex={0} role="region" aria-label="Blind audit misses"><table className="t"><thead><tr><th>Case</th><th>Classifier (v1.1)</th><th>Three auditors</th><th>Majority</th></tr></thead>
                      <tbody>{auMisses.map((m, i) => <tr key={m.mint ?? i}><td>{ref(m.mint)}</td><td><Lab code={m.classifier} /></td><td><span className="inl">{(m.auditors as string[]).map((a, k) => <Lab key={k} code={a} />)}</span></td><td><Lab code={m.majority} /></td></tr>)}</tbody></table></div>
                    <p className="note">None of the three auditors saw the classifier's verdict. The full audit, with each auditor's reason, is in the published audit file.</p>
                  </details>
                )}
              </>
            ) : <Pending what="Validation not published">The numbers appear here once the scoring run is published.</Pending>}
          </section>

          <section className="rsec" id="audit">
            <h2>Blind audit by three AI agents</h2>
            {au ? (
              <>
                <p className="lead">Three independent AI agents (not people) read the raw evidence for {au.casesScored} cases, {au.deadCasesScored} classified dead and {au.controlsScored} alive controls, with no access to the classifier&rsquo;s verdict. The sample was frozen and hashed before any audit.</p>
                <div className="stat-row">
                  <Stat value={pc(au.overall?.majorityAgreement)} label="majority agreement with the classifier, dead cases" ci={ci(au.overall?.majorityAgreement)} n={au.overall?.majorityAgreement?.n} />
                  <Stat value={`${au.overall?.agreeingCases ?? "n/a"} of ${au.deadCasesScored}`} label={`dead cases where the majority matched${au.overall?.noMajority ? `; ${au.overall.noMajority} had no majority` : ""}`} />
                  {kappaAll && <Stat value={kappaOk(kappaAll.n) || kappaAll.n == null ? Number(val(kappaAll)).toFixed(2) : "not estimable"} label="Fleiss kappa between the three auditors, all labels (1 is perfect agreement)" ci={kappaAll.lo != null ? `95% interval ${kappaAll.lo.toFixed(2)} to ${kappaAll.hi.toFixed(2)}` : undefined} n={kappaAll.n} />}
                  {kappaDead && <Stat value={kappaOk(kappaDead.n) || kappaDead.n == null ? Number(val(kappaDead)).toFixed(2) : "not estimable"} label="Fleiss kappa, dead cases and cause labels only" ci={kappaDead.lo != null ? `95% interval ${kappaDead.lo.toFixed(2)} to ${kappaDead.hi.toFixed(2)}` : undefined} n={kappaDead.n} />}
                </div>
                <p className="note">Fleiss kappa measures how often the three agents agree beyond chance. It says the auditors agree with each other; it does not say they are right.</p>
                {pairs.length > 0 && (
                  <>
                    <h3 style={{ marginTop: 30, fontSize: 18 }}>Confusion pairs: classifier to auditor majority</h3>
                    <div className="tablewrap" tabIndex={0} role="region" aria-label="Confusion pairs"><table className="t"><thead><tr><th>Classifier said</th><th>Auditors said</th><th className="n">Cases</th></tr></thead>
                      <tbody>{pairs.map((p) => { const [a, b] = p.pair.split(" -> "); return <tr key={p.pair} style={a === b ? undefined : { background: "var(--sunk)" }}><td><Lab code={a} /></td><td><Lab code={b} />{a !== b && <span className="faint small"> differs</span>}</td><td className="n">{p.n}</td></tr>; })}</tbody></table></div>
                  </>
                )}
                <p className="note"><b>The three auditors are AI agents of one model family</b>, so their kappa is agreement between copies of one kind of reader, not independent human reliability.</p>
                {(au.caveats ?? []).map((c: string, i: number) => <p key={i} className="note">{c}</p>)}
                {av12 && (
                  <div className="callbox" style={{ marginTop: 22 }}>
                    <h3>Post hoc: rules v1.2 against the same auditor labels</h3>
                    <p>Agreement with the auditors was <b>{pc(av12.agreementV11)}</b> under preregistered v1.1 and <b>{pc(av12.agreementV12)}</b> under v1.2, on the same {av12.stillInCohort} cases still in the cohort ({ciText(av12.agreementV11)} and {ciText(av12.agreementV12)}). <b>v1.2 does not improve agreement.</b> {av12.caveat}</p>
                  </div>
                )}
              </>
            ) : <Pending what="Blind audit not published">It appears here with its kappa and its misses when the run is final.</Pending>}
          </section>

          <section className="rsec" id="percause">
            <h2>Agreement per cause</h2>
            {labs.length ? (
              <>
                <p className="lead">For each cause the classifier assigned, how often the AI majority agreed. Small groups carry wide intervals, so read the interval before the percentage.</p>
                <div className="tablewrap" tabIndex={0} role="region" aria-label="Per-cause agreement"><table className="t"><thead><tr><th>Classifier cause</th><th className="n">Cases</th><th className="n">Majority agrees</th><th className="n">Rate, 95% interval</th><th className="n">At least one auditor agrees</th></tr></thead>
                  <tbody>{labs.map((c) => <tr key={c.cause}><td><Lab code={c.cause} /></td><td className="n">{c.n}</td><td className="n">{c.majorityAgrees}</td><td className="n">{pc(c.majorityAgreement)}<div className="faint small">{ciText(c.majorityAgreement)}</div></td><td className="n">{c.atLeastOneAuditorAgrees}</td></tr>)}</tbody></table></div>
                <p className="note">Read: Slow fall, Fast fall (many sellers) and Developer selling are recognised by the auditors; Early buyers, Liquidity removed by another wallet and Undetermined are not, which is where the rules are least reliable.</p>
              </>
            ) : <Pending what="Per-cause agreement not published">It is built from the blind audit.</Pending>}
            {rows(h).length > 0 && Array.isArray(h?.perCause) && (
              <>
                <h3 style={{ marginTop: 30, fontSize: 18 }}>Cited public cases, per cause</h3>
                <div className="tablewrap" tabIndex={0} role="region" aria-label="Per-cause scores on cited cases"><table className="t"><thead><tr><th>Cause</th><th className="n">Public cases</th><th className="n">Found (recall)</th><th className="n">Right when called (precision)</th></tr></thead>
                  <tbody>{h.perCause.filter((c: any) => (c.publicN ?? c.n ?? 0) + (c.predictedN ?? 0) > 0).map((c: any) => { const code = codeOf(c.code); return <tr key={c.code}><td>{code ? <CauseBadge code={code} /> : c.code}</td><td className="n">{c.publicN ?? c.n}</td><td className="n">{val(c.recall) != null ? pc(c.recall) : "n/a"}<div className="faint small">{ciText(c.recall)}</div></td><td className="n">{val(c.precision) != null ? pc(c.precision) : "none called"}<div className="faint small">{ciText(c.precision)}</div></td></tr>; })}</tbody></table></div>
                <p className="note">Held-out set only, n = {h.n}. Intervals this wide mean the set cannot rank the causes.</p>
              </>
            )}
          </section>

          <section className="rsec" id="controls">
            <h2>Alive controls</h2>
            <p className="lead">Controls are tokens that are clearly still trading. A good death test never calls them dead. We ran them two ways.</p>
            <div className="stat-row">
              {setB?.aliveControls && <Stat value={`${setB.aliveControls.flaggedDead} of ${setB.aliveControls.n}`} label="flagged dead by the classifier's own death test" ci={ci(setB.aliveControls.falsePositiveRate)} />}
              {au?.controls && <Stat value={`${ctlStrict} of ${au.controls.n}`} label={`on a different sample: auditors agreed on one dead label (${au.controls.majorityCalledDead} of ${au.controls.n} had two or more say "not alive")`} />}
              {near && <Stat value={`${near.falsePositives ?? near.flaggedDead ?? near.flagged ?? "n/a"} of ${near.n ?? "n/a"}`} label="near-miss controls (almost dead but still trading) flagged dead" ci={ci(near.falsePositiveRate ?? near.rate)} />}
            </div>
            <div className="prose" style={{ marginTop: 18 }}>
              <p>These are different tests and the numbers should not be merged. The classifier&rsquo;s 0 of 60 says its death rule did not fire on healthy tokens. The auditors&rsquo; 8 of 20 says that when an AI reads a thin, nearly silent token it often judges it dead, including tokens we would call alive. The controls in that audit were picked to be hard, so 40% is not a false-alarm rate for the cohort.</p>
              {setB?.aliveControls?.note && <p>{setB.aliveControls.note}</p>}
            </div>
            {auCtl.length > 0 && (
              <details className="disclose" style={{ marginTop: 18 }}>
                <summary>The {auCtl.length} alive controls the AI majority called dead</summary>
                <div className="tablewrap" tabIndex={0} role="region" aria-label="Alive controls called dead"><table className="t"><thead><tr><th>Token</th><th>Three auditors</th><th>One reason given</th></tr></thead>
                  <tbody>{auCtl.map((m, i) => <tr key={m.mint ?? i}><td><a className="u mono" href={`https://solscan.io/token/${m.mint}`} target="_blank" rel="noopener">{short(m.mint)}</a></td><td><span className="inl">{(m.auditors as string[]).map((a, k) => <Lab key={k} code={a} />)}</span></td><td className="small">{m.reasons?.[0]?.reason}</td></tr>)}</tbody></table></div>
              </details>
            )}
          </section>

          <section className="rsec" id="gold">
            <h2>Cited public cases</h2>
            <p className="lead">Cases whose cause a public source already described, with the mint resolved on Solscan. We never guess a mint.</p>
            {v ? <div className="stat-row">
              <Stat value={v.candidates ?? "n/a"} label="cited public cases found" />
              <Stat value={v.eligible ?? "n/a"} label="that sit inside our cohort and can be scored" />
              <Stat value={v.split ? `${v.split.dev?.n ?? v.split.dev} / ${v.split.heldOut?.n ?? v.split.heldOut}` : "n/a"} label="development / held-out split, fixed before scoring" />
              {setB?.deadCandidates && <Stat value={`${setB.deadCandidates.scorable ?? "n/a"} of ${setB.deadCandidates.found ?? "n/a"}`} label="set B cases scorable, assembled after the rules were frozen" />}
            </div> : null}
            {h && <p className="note" style={{ marginTop: 16 }}>Held-out score: {h.hits ?? 0} of {h.n} matched, {h.undetermined ?? 0} left undetermined. The agreement kappa is <b>not estimable</b> at this size{h.kappa && kappaOk(h.kappa.n) ? `: ${Number(val(h.kappa)).toFixed(2)}` : ` (n = ${h.n ?? 2})`}, so we do not quote one.</p>}
            {setB?.deadCandidates?.note && <p className="note">{setB.deadCandidates.note}</p>}
            {g12 && <p className="note"><b>Post hoc:</b> rules v1.2 matched {g12.hits} of {g12.n} of the same public cases. {g12.label}.</p>}
            <p className="note">The preregistered v1.1 results stay published under <code>data/public/v1/rules-v1.1/</code>; what changed in v1.2 is in <code>docs/RULES-V1.2.md</code>.</p>
            {v?.excluded?.length > 0 && (
              <details className="disclose" style={{ marginTop: 14 }}>
                <summary>{v.excluded.length} cited cases excluded, and why</summary>
                <div className="tablewrap" tabIndex={0} role="region" aria-label="Excluded cases"><table className="t"><thead><tr><th>Token</th><th>Reason</th></tr></thead><tbody>{v.excluded.map((e: any, i: number) => <tr key={e.mint ?? i}><td>{withhold(e.symbol ?? short(e.mint))}</td><td className="small">{e.reason}</td></tr>)}</tbody></table></div>
              </details>
            )}
            <div className="prose" style={{ marginTop: 18 }}><p>The split and rules are pre-registered on devnet; see the <Link className="u" prefetch={false} href="/method#prereg">method page</Link>.</p></div>
          </section>

          <section className="rsec" id="matrix">
            <h2>Confusion on the held-out cases</h2>
            {matrix && labels ? (
              <>
                <p className="lead">Rows are public labels, columns are Morgue&rsquo;s verdicts. The diagonal is agreement. With two cases this is a record, not a statistic.</p>
                <div className="tablewrap" tabIndex={0} role="region" aria-label="Confusion matrix"><table className="t cm"><thead><tr><th>Public \ Verdict</th>{labels.map((l) => <th key={l} className="n">{l}</th>)}</tr></thead>
                  <tbody>{matrix.map((row, i) => <tr key={i}><td><b>{labels![i]}</b></td>{row.map((x, j) => <td key={j} className="n"><span className="cell" style={{ ["--a" as string]: Math.min(4, x) * (i === j ? 1 : 0.6) }}>{x}</span></td>)}</tr>)}</tbody></table></div>
              </>
            ) : <Pending what="Matrix not published">It is built from the held-out run.</Pending>}
            {(v?.changesAfterMisses ?? v?.changes)?.length > 0 && <div className="prose" style={{ marginTop: 18 }}><h3>Changes after misses</h3><ul>{(v.changesAfterMisses ?? v.changes).map((c: any, i: number) => <li key={i}><b>{c.date}.</b> {c.what}{c.rescore ? ` Re-score: ${c.rescore}.` : ""}</li>)}</ul></div>}
          </section>

          {v?.recall && (() => {
            const R = v.recall; const w = R.recallWilson95 as [number, number] | undefined;
            return (
              <section className="rsec" id="recall">
                <h2>Coverage: is the cohort complete?</h2>
                <p className="lead">No. The cohort is a sample of what the pool search lists, not a census of every token that died.</p>
                <div className="kv">
                  <Stat value={`${R.inCohort} of ${R.documentedDeadInWindow}`} label="documented dead tokens created in the window that are in the cohort" ci={w ? `Wilson 95% interval ${(w[0] * 100).toFixed(0)} to ${(w[1] * 100).toFixed(0)}%` : undefined} n={R.documentedDeadInWindow} />
                </div>
                <p className="note">{R.reading}</p>
                {R.enumerationTest && <p className="note">{R.enumerationTest}</p>}
                {R.missing?.length > 0 && (
                  <details style={{ marginTop: 12 }}>
                    <summary>The {R.missing.length} documented tokens checked</summary>
                    <div className="tablewrap" tabIndex={0} role="region" aria-label="Recall check"><table className="t"><thead><tr><th>Token</th><th>In cohort</th><th>Why not</th></tr></thead><tbody>{R.missing.map((m: any) => <tr key={m.mint}><td>{m.name}</td><td>{m.inCohort ? "yes" : "no"}</td><td className="small">{m.removedBy}. {m.detail}</td></tr>)}</tbody></table></div>
                  </details>
                )}
                {revived?.list?.length > 0 && (
                  <>
                    <h3 style={{ margin: "26px 0 8px", fontSize: 18 }}>Recovered tokens</h3>
                    <p className="small muted" style={{ marginBottom: 10 }}>{revived.n} admitted tokens recovered above the death test and left the cohort. Their case numbers stay reserved.</p>
                    <ul className="plain">{revived.list.map((x: any) => <li key={x.mint}><Link className="u" prefetch={false} href={`/case/${x.mint}`}>{x.symbol} (case {x.caseNo})</Link>{x.revivedAt ? <span className="faint">, recovered {x.revivedAt.slice(0, 10)}, pool reserve ${Math.round(x.reserveUsd).toLocaleString("en-US")}</span> : null}</li>)}</ul>
                  </>
                )}
              </section>
            );
          })()}

          {v?.onChainSpotCheck && (() => {
            const O = v.onChainSpotCheck; const w = O.disagreeWilson95 as [number, number] | undefined;
            return (
              <section className="rsec" id="spot">
                <h2>On-chain spot check of the labels</h2>
                <p className="lead">For {int(O.tokensRead)} tokens we read the first transactions and compared them with the label.</p>
                <div className="kv">
                  <Stat value={`${int(O.disagrees)} of ${int(O.checkable)}`} label="checkable labels where the chain read points somewhere else" ci={w ? `Wilson 95% interval ${(w[0] * 100).toFixed(0)} to ${(w[1] * 100).toFixed(0)}%` : undefined} n={O.checkable} />
                </div>
                <p className="note">{O.caveat}</p>
              </section>
            );
          })()}

          <section className="rsec" id="limits">
            <h2>Honest limits</h2>
            {v?.caveat && <div className="callbox" style={{ marginBottom: 20 }}><h3>From the scoring run</h3><p>{v.caveat}</p></div>}
            <div className="limits">
              <div><b>The auditors are AI agents.</b> Their agreement shows the rules are readable, not that the verdicts match ground truth.</div>
              <div><b>The cited set is tiny.</b> Intervals are wide on purpose; we show them rather than hide them.</div>
              <div><b>Same data, same blind spots.</b> The verdict, the audit and the controls all rest on what Coingecko&rsquo;s data shows.</div>
              <div><b>Sources are interpretations.</b> A public account of a rug is a reading of events; we link each so you can judge it.</div>
            </div>
            <p className="note">Read the <Link className="u" href="/method">method</Link> for every threshold, or the <Link className="u" href="/report">report</Link> for the results this validation qualifies.</p>
            <Attribution>Evidence packets are built from</Attribution>
          </section>
        </div>
      </div>
    </div>
  );
}
