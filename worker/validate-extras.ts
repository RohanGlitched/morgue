/**
 * Adds gold set B and the blind audit to data/public/v1/validation.json and docs/VALIDATION.md (idempotent: replaces the block
 * between the markers). Run after worker/validate.ts and, when results exist, worker/audit-score.ts.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { classify } from "../src/core/rules/classify";
import { extract } from "../src/core/rules/features";
import { ROOT } from "./lib";

const P = (f: string) => path.join(ROOT, f);
const J = (f: string) => JSON.parse(readFileSync(P(f), "utf8"));
const pct = (w: any) => (w ? `${(w.value * 100).toFixed(0)}% (95% CI ${(w.lo * 100).toFixed(0)} to ${(w.hi * 100).toFixed(0)}%, n=${w.n})` : "n/a");

const cands = J("gold/setB-candidates.json");
const elig = J("gold/setB-eligibility.json").results as any[];
const bRows = elig.map((r) => {
  const c = cands.find((x: any) => x.mint === r.mint);
  let rules: string | null = null;
  let status: string | null = null;
  if (r.eligible) {
    const e = J(`data/private/evidence-gold-b/${r.mint}.json`);
    const v: any = classify(extract(e));
    rules = v.status === "undetermined" ? "U" : v.code;
    status = v.status;
  }
  return { mint: r.mint, symbol: r.symbol, publicCode: r.public_code, publicConfidence: c?.confidence, sources: c?.source_urls, eligible: r.eligible, reason: r.reason, rulesCode: rules, rulesStatus: status, outcome: !r.eligible ? "not scored" : rules === r.public_code ? "hit" : "miss" };
});
const ctl = J("gold/setB-controls-result.json");
const setB = {
  label: "v1.1 gold set B (assembled Dec 4, after rules were frozen)",
  frozen: "docs/setB-manifest.json, commit f24fe09, before any scoring",
  deadCandidates: { found: cands.length, scorable: bRows.filter((r) => r.eligible).length, note: "The target of 40+ cited, scorable cases was not reachable from public sources. Pages that name a cause rarely give a verifiable mint; lists of rugs carry no mints.", rows: [...bRows.filter((r) => r.outcome === "miss"), ...bRows.filter((r) => r.outcome !== "miss")] },
  aliveControls: { n: ctl.n, flaggedDead: ctl.falsePositives, falsePositiveRate: ctl.falsePositiveRate, note: ctl.note },
};
const aud = existsSync(P("data/public/v1/audit.json")) ? J("data/public/v1/audit.json") : null;

const v = J("data/public/v1/validation.json");
v.setB = setB;
if (aud) v.blindAudit = aud;
writeFileSync(P("data/public/v1/validation.json"), JSON.stringify(v, null, 1));

let md = `\n<!-- extras:start -->\n## Gold set B (assembled Dec 4, after rules were frozen)\n\nFrozen and hashed before scoring (\`docs/setB-manifest.json\`, commit f24fe09).\n\n### Dead candidates from public sources\n\nOnly ${cands.length} tokens with a verifiable mint and a cited cause were found; ${setB.deadCandidates.scorable} could be scored. The 40+ target was not reachable from public sources and the set was not padded with model labels.\n\n`;
for (const r of setB.deadCandidates.rows) md += `- ${r.symbol}: public cause ${r.publicCode} (${r.publicConfidence} confidence). ${r.eligible ? `Rules v1.1 say ${r.rulesCode} (${r.rulesStatus}): **${r.outcome}**.` : `Not scored: ${r.reason}.`}\n`;
md += `\n### Alive controls (false positives of the death test)\n\n${ctl.n} tokens that were clearly alive (reserve at least $50,000, 24h volume at least $5,000, pool at least 21 days old at the snapshot), chosen by seeded hash. The death test called ${ctl.falsePositives} of them dead: false positive rate ${pct(ctl.falsePositiveRate)}. This tests the death test only, not the cause classification.\n`;
if (aud) {
  md += `\n## Blind audit by three AI agents\n\n**The auditors are AI agents reading raw evidence bundles, not humans.** Each of 140 cases (${aud.deadCasesScored} dead, ${aud.controlsScored} alive controls) was audited independently by three agents that saw the raw facts and the rule text and no classifier label. The sample was frozen and hashed first (\`docs/audit-manifest.json\`, commit 8329d0e) and is stratified by the classifier's cause, so overall agreement is not a cohort-wide accuracy.\n\n`;
  md += `\n### Disagreements first (${aud.missesFirst.length})\n\n`;
  for (const m of aud.missesFirst.slice(0, 60)) md += `- ${m.mint.slice(0, 8)}...: classifier ${m.classifier}, auditors ${m.auditors.join("/")}, majority ${m.majority}\n`;
  md += `- Agreement of the auditors' majority with the classifier, dead cases: ${pct(aud.overall.majorityAgreement)}. No majority: ${aud.overall.noMajority}. Dead cases the auditors called alive: ${aud.overall.auditorsCalledAliveOnDeadCase}.\n- Alive controls the auditors' majority called dead: ${aud.controls.majorityCalledDead} of ${aud.controls.n} (${pct(aud.controls.calledDeadRate)}). The death test called none of the 60 controls dead, so on these the AI auditors are stricter than the death test. The controls were chosen from vitals (reserve at least $50,000, 24h volume at least $5,000); auditors who disagreed read the day candles and trader totals, which for several of these tokens show near-zero volume beside a large pool, or contradict each other. That is a data-quality finding about those tokens, not evidence they are dead.
- Audit history: the first pass lost about 107 auditor files when the working disk filled. Those pairs (auditor 2 on 97 cases, auditor 3 on 10) were re-run by fresh auditor agents under the same rules and the same independence instructions. Each auditor saw only the README and the bundles.
`;
  if (aud.fleissKappaAllLabels) md += `- Fleiss' kappa between auditors (all labels): ${aud.fleissKappaAllLabels.kappa.toFixed(2)} (95% CI ${aud.fleissKappaAllLabels.lo.toFixed(2)} to ${aud.fleissKappaAllLabels.hi.toFixed(2)}).\n`;
  if (aud.fleissKappaDeadCauseOnly) md += `- Fleiss' kappa, dead causes only: ${aud.fleissKappaDeadCauseOnly.kappa.toFixed(2)} (95% CI ${aud.fleissKappaDeadCauseOnly.lo.toFixed(2)} to ${aud.fleissKappaDeadCauseOnly.hi.toFixed(2)}).\n`;
  md += `\n### By classifier cause\n\n| Cause | n | Majority agrees | Agreement |\n|---|---|---|---|\n`;
  for (const c of aud.perCause) md += `| ${c.cause} | ${c.n} | ${c.majorityAgrees} | ${pct(c.majorityAgreement)} |\n`;
  md += `\n### Confusion pairs (classifier to auditor majority), largest first\n\n`;
  for (const p of aud.confusionClassifierToAuditorMajority.slice(0, 25)) md += `- ${p.pair}: ${p.n}\n`;
  md += `\nFull rows with each auditor's one-line reason are in \`data/public/v1/audit.json\`.\n`;
} else md += `\n## Blind audit\n\nNot yet complete.\n`;
md += `<!-- extras:end -->\n`;
let cur = readFileSync(P("docs/VALIDATION.md"), "utf8");
cur = cur.replace(/\n<!-- extras:start -->[\s\S]*<!-- extras:end -->\n/, "");
writeFileSync(P("docs/VALIDATION.md"), cur.trimEnd() + "\n" + md);
console.log("extras written; set B scorable", setB.deadCandidates.scorable, "audit", !!aud);
