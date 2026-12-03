import Link from "next/link";
import type { Metadata } from "next";
import { promises as fs } from "node:fs";
import path from "node:path";
import { loadOptional } from "@/ui/load";
import { CAUSES, type VerdictCode } from "@/core/causes";
import { BAND_OF } from "@/ui/causes";
import { Stat, Pending, CauseBadge, Attribution } from "@/ui";
import { pct, range, withhold } from "@/ui/fmt";
import "../report/report.css";
import "../method/method.css";

export const revalidate = 3600;
export const metadata: Metadata = { title: "Validation: testing the verdicts", description: "The gold set, the held-out score, the misses first, and honest limits." };

const TOC = [["why", "Why validate"], ["gold", "The gold set"], ["scores", "Held-out scores"], ["misses", "Misses first"], ["matrix", "Confusion matrix"], ["changes", "Changes after misses"], ["limits", "Honest limits"]];
const CODES: VerdictCode[] = ["F", "S", "W1", "W2", "E", "P", "D", "U"];
const ci = (x: any) => (x && x.lo != null ? range(x.lo, x.hi) : undefined);

async function split() {
  try { return JSON.parse(await fs.readFile(path.join(process.cwd(), "gold", "split.json"), "utf8")) as { seed: number; createdAt: string; rules: string; n: number; train: string[]; test: string[] }; } catch { return null; }
}

export default async function Validation() {
  const [v, sp] = await Promise.all([loadOptional("validation.json"), split()]);
  const h = v?.heldOut ?? null;
  const goldN = v?.goldSize;
  const sd = v?.split ? [v.split.dev?.n ?? v.split.dev, v.split.heldOut?.n ?? v.split.heldOut] : null;
  const range2 = (x: any) => (Array.isArray(x) ? `${(x[0] * 100).toFixed(0)} to ${(x[1] * 100).toFixed(0)}%` : x?.lo != null ? `${(x.lo * 100).toFixed(0)} to ${(x.hi * 100).toFixed(0)}%` : undefined);
  const misses: any[] = h?.misses ?? v?.misses ?? [];
  const conf = h?.confusion ?? v?.confusion ?? null;
  let labels: string[] | null = null, matrix: number[][] | null = null;
  if (conf?.matrix && conf?.labels) { labels = conf.labels; matrix = conf.matrix; }
  else if (conf && typeof conf === "object") { const rowsK = Object.keys(conf); const colsK = Array.from(new Set(rowsK.flatMap((k) => Object.keys(conf[k] ?? {})))); const all = Array.from(new Set([...rowsK, ...colsK])); if (all.length && typeof conf[rowsK[0]] === "object") { labels = all; matrix = all.map((a) => all.map((b) => Number(conf[a]?.[b] ?? 0))); } }
  const kap = h?.kappa ?? null;
  return (
    <div className="wrap">
      <header className="page-head">
        <span className="eyebrow">Validation</span>
        <h1>Testing the verdicts against cited public cases</h1>
        <p className="lede">A cause is a model's call. We check it against a gold set of cases whose cause a public source has already described. The held-out half is scored once, and the misses are shown before the hits.</p>
      </header>
      <div className="layout-toc" style={{ marginTop: 28 }}>
        <nav className="toc" aria-label="On this page"><h2>On this page</h2>{TOC.map(([id, l]) => <a key={id} href={`#${id}`}>{l}</a>)}</nav>
        <div>
          <section className="rsec" id="why">
            <h2>Why validate</h2>
            <div className="prose">
              <p>We report how often a single verdict matches the gold label, and we publish every miss. The cohort-wide shares in the report are sums of probabilities, which are less sensitive to a single wrong call than any one verdict.</p>
              <p>Where a number is not yet available this page says <b>pending</b> and shows nothing in its place.</p>
            </div>
          </section>

          <section className="rsec" id="gold">
            <h2>The gold set</h2>
            <p className="lead">Cases come from public, cited accounts of how a token died, split into a development half and a held-out half before scoring.</p>
            {v ? <div className="stat-row">
              <Stat value={goldN ?? "n/a"} label="gold cases in total" />
              <Stat value={sd ? `${sd[0]} / ${sd[1]}` : "n/a"} label="development / held-out split; tuning uses development cases only" />
              <Stat value={v?.eligible != null ? `${v.eligible} of ${v.candidates}` : "pending"} label="public cited cases that can be scored (each mint resolved on Solscan, none guessed)" />
            </div> : <Pending what="Gold set size and split not published yet">The counts appear here with the scoring run. We do not quote sizes from an earlier draft.</Pending>}
            <div className="prose" style={{ marginTop: 22 }}>
              <ul>
                <li><b>Cited public cases.</b> Each gold case is a token whose cause a public source has described, with the mint resolved on Solscan and the source linked. We never guess a mint, and no model supplies a label.</li>
                <li><b>Eligible means scorable.</b> A case counts only if it falls inside our cohort window and has the data a verdict needs.</li>
                <li><b>Fixed in advance.</b> The split and the rules are pre-registered on devnet, see the <Link className="u" href="/method#prereg">method page</Link>.</li>
              </ul>
            </div>
            
            {v?.interRater && <div className="kv" style={{ marginTop: 22 }}><Stat value={Number(v.interRater.kappa).toFixed(2)} label="agreement between the two raters (Cohen's kappa)" ci={v.interRater.ci ? `95% interval ${v.interRater.ci[0].toFixed(2)} to ${v.interRater.ci[1].toFixed(2)}` : undefined} n={v.interRater.n} /></div>}
          </section>

          <section className="rsec" id="scores">
            <h2>Held-out scores</h2>
            {h ? (
              <>
                <p className="lead">Scored once on {h.n} held-out cases, rules v{v.rules ?? "1.1"}{v.scoredAt ? `, ${v.scoredAt}` : ""}.</p>
                <div className="stat-row">
                  {kap != null && <Stat value={Number(kap.value ?? kap).toFixed(2)} label="agreement with the gold labels (kappa)" ci={kap.lo != null ? `95% interval ${kap.lo.toFixed(2)} to ${kap.hi.toFixed(2)}` : undefined} n={h.n} />}
                  {h.agreementRate != null && <Stat value={pct(h.agreementRate, 0)} label="of single verdicts match the gold label" n={h.n} />}
                  {h.undeterminedRate != null && <Stat value={pct(h.undeterminedRate, 0)} label="of cases left undetermined" n={h.n} />}
                </div>
                {v.perCause?.length ? (
                  <div className="tablewrap" tabIndex={0} role="region" aria-label="Table 1" style={{ marginTop: 26 }}><table className="t"><thead><tr><th>Cause</th><th className="n">Gold cases</th><th className="n">Found (recall)</th><th className="n">Right when called (precision)</th></tr></thead>
                    <tbody>{v.perCause.map((c: any) => <tr key={c.code}><td><CauseBadge code={c.code} /></td><td className="n">{c.n}</td><td className="n">{c.recall != null ? pct(c.recall, 0) : "n/a"}<div className="faint small">{range2(c.wilson?.recall ?? c.wilson)}</div></td><td className="n">{c.precision != null ? pct(c.precision, 0) : "n/a"}<div className="faint small">{range2(c.wilson?.precision)}</div></td></tr>)}</tbody></table></div>
                ) : null}
              </>
            ) : <Pending what="Held-out scores not published">The held-out cases are scored once, after the rules and the gold labels are final. Until that run is published we show no accuracy, kappa or per-cause figure.</Pending>}
          </section>

          <section className="rsec" id="misses">
            <h2>Misses first</h2>
            {misses.length ? (
              <>
                <p className="lead">Every held-out case where the verdict and the gold label disagree, before any hit.</p>
                <div className="tablewrap" tabIndex={0} role="region" aria-label="Table 2"><table className="t"><thead><tr><th>Case</th><th>Gold label</th><th>Morgue verdict</th><th>Sources</th></tr></thead>
                  <tbody>{misses.map((m: any) => <tr key={m.mint ?? m.id}><td>{m.mint ? <Link className="u" href={`/case/${m.mint}`}>{withhold(m.symbol ?? m.id ?? m.mint.slice(0, 6))}</Link> : withhold(m.symbol ?? m.id)}</td><td><CauseBadge code={(m.public_code ?? m.gold) as VerdictCode} /></td><td><CauseBadge code={(m.rules_code ?? m.rules) as VerdictCode} />{m.status && <div className="faint small">{m.status}</div>}</td><td>{(m.source_urls ?? []).slice(0, 2).map((u: string, i: number) => <a key={i} className="u" href={u} target="_blank" rel="noopener">Source {i + 1}</a>)}{m.note ?? ""}</td></tr>)}</tbody></table></div>
              </>
            ) : <Pending what={h ? "No misses listed" : "Misses not published"}>{h ? "The held-out run lists none." : "They appear here, above everything else, once the held-out run exists."}</Pending>}
          </section>

          <section className="rsec" id="matrix">
            <h2>Confusion matrix</h2>
            {matrix && labels ? (
              <>
                <p className="lead">Rows are gold labels, columns are Morgue's verdicts. The diagonal is agreement.</p>
                <div className="tablewrap" tabIndex={0} role="region" aria-label="Table 3"><table className="t cm"><thead><tr><th>Gold \ Verdict</th>{labels.map((l: string) => <th key={l} className="n">{l}</th>)}</tr></thead>
                  <tbody>{matrix.map((row: number[], i: number) => <tr key={i}><td><b>{labels![i]}</b></td>{row.map((x, j) => <td key={j} className="n"><span className="cell" style={{ ["--a" as string]: i === j ? Math.min(4, x) : Math.min(4, x) * 0.6 }}>{x}</span></td>)}</tr>)}</tbody></table></div>
              </>
            ) : <Pending what="Matrix not published">It is built from the held-out run and appears with it.</Pending>}
          </section>

          <section className="rsec" id="changes">
            <h2>Changes after misses</h2>
            {(v?.changesAfterMisses ?? v?.changes)?.length ? (
              <div className="prose"><ul>{(v.changesAfterMisses ?? v.changes).map((c: any, i: number) => <li key={i}><b>{c.date}.</b> {c.what}{c.rescore ? ` Re-score: ${c.rescore}.` : ""}</li>)}</ul></div>
            ) : <Pending what="No changes yet">Any rule change made after reading the misses is listed here with its re-score, so the first run stays visible.</Pending>}
          </section>

          <section className="rsec" id="limits">
            <h2>Honest limits</h2>
            {v?.caveat && <div className="callbox" style={{ marginBottom: 20 }}><h3>From the scoring run</h3><p>{v.caveat}</p></div>}
            <div className="limits">
              <div><b>Small set.</b> The public cited gold set is small, so intervals are wide; we show them rather than hide them.</div>
              <div><b>Sources are not always certain.</b> A public account of a rug is itself an interpretation; we link each one so you can judge it.</div>
              <div><b>Only some cases are scorable.</b> Many public cases fall outside our cohort window or lack the data, so the scored set is smaller than the candidate list.</div>
              <div><b>Same data, same blind spots.</b> The verdict and the check both rest on what Coingecko's data shows.</div>
            </div>
            <p className="note">Read the <Link className="u" href="/method">method</Link> for every threshold, or the <Link className="u" href="/report">report</Link> for the results this validation qualifies.</p>
            <Attribution>Evidence packets are built from</Attribution>
          </section>
        </div>
      </div>
    </div>
  );
}
