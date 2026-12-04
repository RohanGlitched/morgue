/**
 * Adds gold set B and the blind audit to data/public/v1/validation.json and docs/VALIDATION.md (idempotent: replaces the block
 * between the markers). Run after worker/validate.ts and, when results exist, worker/audit-score.ts.
 */
import { wilson } from "../src/core/stats";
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
    const v: any = classify(extract(e), "1.1");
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

// post hoc: rules v1.2 on the same gold cases (v1.2 was written after these were scored; this is not a test of v1.2)
const split = J("gold/split-public.json");
const aElig = J("gold/public-eligibility.json").results.filter((r: any) => r.eligible);
const v12Gold = [
  ...aElig.map((r: any) => ({ set: "A", split: split.heldOut.includes(r.mint) ? "held-out" : "dev", symbol: r.symbol, mint: r.mint, publicCode: r.public_code, path: `data/private/evidence-gold/${r.mint}.json` })),
  ...bRows.filter((r) => r.eligible).map((r) => ({ set: "B", split: "n/a", symbol: r.symbol, mint: r.mint, publicCode: r.publicCode, path: `data/private/evidence-gold-b/${r.mint}.json` })),
].map((g) => {
  const e = J(g.path);
  const x: any = classify(extract(e), "1.2");
  const y: any = classify(extract(e), "1.1");
  const c12 = x.status === "undetermined" ? "U" : x.code;
  const c11 = y.status === "undetermined" ? "U" : y.code;
  return { set: g.set, split: g.split, symbol: g.symbol, publicCode: g.publicCode, v11: c11, v12: c12, v12Status: x.status, hitV12: c12 === g.publicCode };
});
const nearMiss = existsSync(P("gold/setC-nearmiss-result.json")) ? J("gold/setC-nearmiss-result.json") : null;
const av12 = existsSync(P("data/public/v1/audit-v12.json")) ? J("data/public/v1/audit-v12.json") : null;
const v = J("data/public/v1/validation.json");
v.setB = setB;
v.v12OnGold = { label: "POST HOC: rules v1.2 on the same public cases (v1.2 was written after they were scored)", rows: v12Gold, hits: v12Gold.filter((r) => r.hitV12).length, n: v12Gold.length };
if (nearMiss) v.nearMissControls = nearMiss;
const strictNM = existsSync(P("gold/setC-strict-result.json")) ? J("gold/setC-strict-result.json") : null;
if (strictNM) v.nearMissStrict = strictNM;
if (av12) v.auditV12 = av12;
if (aud) v.blindAudit = aud;
// cohort recall: documented dead in-window tokens that are NOT in the cohort, and which stage removed each
if (existsSync(P("data/public/v1/recall-probe.json")) && existsSync(P("data/public/v1/recall-enum.json"))) {
  const pr = J("data/public/v1/recall-probe.json");
  const en: any[] = J("data/public/v1/recall-enum.json");
  const recall = pr.tokens.map((t: any) => {
    const e = en.filter((x) => x.name === t.name);
    const withFilter = e.find((x) => x.holderCountMin === 300);
    const without = e.find((x) => x.holderCountMin === 0);
    return {
      name: t.name,
      mint: t.mint,
      inCohort: false,
      removedBy: "Enumeration (stage A of the method): the pool search did not return the pool",
      detail: `Replaying the search for the pool's creation day: pool ${withFilter?.poolFoundOnPage ? "found" : "not returned"} with the 300-holder filter the cohort run used${without ? `, and ${without.poolFoundOnPage ? "found" : "not returned"} without any holder filter (${without.poolsSeenInSlice} pools listed that day on that exchange)` : ""}. Holders now ${t.holdersNow}, ${t.holdersMax30d} at most in the last 30 days, reserve now $${Math.round(t.reserveNowUsd ?? 0).toLocaleString("en-US")}.`,
      holdersNow: t.holdersNow,
      peakHolders30d: t.holdersMax30d,
      reserveNowUsd: t.reserveNowUsd,
      wouldHaveFailedHolderFilter: !(t.holdersNow != null && t.holdersNow >= 300),
      readAfterCohortRun: pr.at,
    };
  });
  const n = recall.length + 1; // plus MIKA: documented and in the cohort
  const w = wilson(1, n);
  v.recall = {
    label: "Cohort recall on documented dead tokens created inside the window",
    documentedDeadInWindow: n,
    inCohort: 1,
    missing: recall,
    recallPoint: 1 / n,
    recallWilson95: [w.lo, w.hi],
    reading: "Four of the five documented dead tokens in the window are not in the cohort. None was removed by a notability, death or exclusion screen: the pool search never returned them, with the 300-holder filter or without it. The cohort is therefore a lower bound of what died, and a sample of what the pool search lists, not a census. The cause shares describe that listed population.",
    enumerationTest: "A full enumeration-completeness test (compare the search with an independent list of graduations) was not run: no independent per-day list was available within the call budget.",
  };
}
if (existsSync(P("data/public/v1/supply/aggregate-frozen.json"))) {
  const ag = J("data/public/v1/supply/aggregate-frozen.json");
  const cc = ag.chainCheck;
  const checkable = cc.agrees + cc.disagrees;
  const w = wilson(cc.disagrees, checkable);
  v.onChainSpotCheck = {
    label: "On-chain spot check of the labels",
    version: ag.version,
    tokensRead: ag.n,
    checkable,
    agrees: cc.agrees,
    disagrees: cc.disagrees,
    notChecked: cc.notChecked,
    disagreeRate: cc.disagrees / checkable,
    disagreeWilson95: [w.lo, w.hi],
    note: cc.note,
    caveat: "Coverage is not random: tokens were read in order of profit, largest first, so this describes the bigger cases and not the whole cohort. 'Disagrees' means the chain read points to launch-slot concentration, an outside-pool transfer or a non-exchange funder cluster where the label assumes broad buying; it is not a count of wrong labels.",
  };
}
writeFileSync(P("data/public/v1/validation.json"), JSON.stringify(v, null, 1));

let mdPre = "";
mdPre += `\n## Near-miss controls (set C, assembled Dec 4 after external review)\n\nThe alive controls of set B sit far from the death screen (reserve at least $50,000 against a screen of under $5,000), so they cannot fail. Set C is the test that can: ${nearMiss ? nearMiss.n : 0} tokens in the cohort roster with a reserve of $1,000 to under $5,000 that still trade (24h volume of at least $500), frozen and hashed before the death test was run (docs/setC-manifest.json, commit a8d33f2).\n\n`;
if (nearMiss) mdPre += `**The death test called ${nearMiss.falsePositives} of ${nearMiss.n} dead (${pct(nearMiss.falsePositiveRate)}).** Reading: the test's "real volume" floor is $100 or 0.5% of the token's own peak day, whichever is larger, so a token trading above $500 a day but below 0.5% of a large peak counts as dead. The median 24h volume of the ${nearMiss.falsePositives} flagged tokens is about $1,150. Whether these are dead or merely dying is a matter of definition: the cohort's "dead" means "reserve under $5,000 and no day above the volume floor in 14 days", not "empty" and not "no trades". This is the most important caveat on the death test.\n`;
if (strictNM) mdPre += `\nUnder the strict definition (reserve under $1,000 and no day with $100 or more of volume in the last 7 days) ${strictNM.stillFlaggedStrict} of the ${strictNM.collapsedByMainTest} flagged controls are still flagged (${strictNM.strictFlaggedOfAll} of ${strictNM.n} overall). This is close to true by construction, because these controls hold at least $1,000 in the pool; the volume arm alone is met by 6 of the 36. So the strict definition does not flag tokens that are merely quiet, and the collapse definition is the one that is relative to each token's own peak.\n`;
mdPre += `\n## Rules v1.2 on the same public cases (post hoc)\n\nv1.2 was written after these cases were scored, so this is not a test of v1.2.\n\n`;
for (const r of v12Gold) mdPre += `- ${r.symbol} (set ${r.set}, ${r.split}): public ${r.publicCode}; v1.1 ${r.v11}; v1.2 ${r.v12} (${r.v12Status}): ${r.hitV12 ? "hit" : "miss"}.\n`;
mdPre += `\n${v12Gold.filter((r) => r.hitV12).length} of ${v12Gold.length} hits under v1.2.\n`;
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
if (av12) {
  md += `\n### Blind audit: rules v1.2 against the same labels (post hoc)\n\n${av12.caveat}\n\n- v1.1 agreement with the auditors' majority on the ${av12.stillInCohort} sampled dead cases still in the cohort: ${pct(av12.agreementV11)}.\n- v1.2 agreement on the same cases: ${pct(av12.agreementV12)}. v1.2 does not improve agreement with the auditors: its changes are principled gates and exclusions, not tuning to them.\n- ${av12.excluded} sampled cases are excluded in v1.2 (old tokens re-pooled, or peak after death).\n`;
  for (const p of av12.confusionV12ToAuditorMajority.slice(0, 10)) md += `  - ${p.pair}: ${p.n}\n`;
}
md += `<!-- extras:end -->\n`;
let cur = readFileSync(P("docs/VALIDATION.md"), "utf8");
cur = cur.replace(/\n<!-- extras:start -->[\s\S]*<!-- extras:end -->\n/, "");
writeFileSync(P("docs/VALIDATION.md"), cur.trimEnd() + "\n" + mdPre + md);
console.log("extras written; set B scorable", setB.deadCandidates.scorable, "audit", !!aud);
