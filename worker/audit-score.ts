/**
 * Scores the blind audit. Reads private/audit/results.jsonl (one JSON per line: {auditor, mint, alive, cause, confidence, reason}),
 * the private key data/private/audit-key.json and gold/audit-sample.json. Writes data/public/v1/audit.json (misses first).
 * The auditors are AI agents reading raw evidence, not humans; this is stated in the output.
 * Usage: tsx worker/audit-score.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { rng, wilson } from "../src/core/stats";
import { ROOT } from "./lib";

const P = (f: string) => path.join(ROOT, f);
const label = (r: any) => (r.alive ? "ALIVE" : r.cause ?? "U");

/** Fleiss' kappa for a fixed number of raters per item. rows: list of label arrays (same length). */
function fleiss(rows: string[][]) {
  const n = rows[0]?.length ?? 0;
  const cats = [...new Set(rows.flat())];
  if (rows.length < 2 || n < 2) return null;
  const Pi = rows.map((r) => {
    const c: Record<string, number> = {};
    for (const x of r) c[x] = (c[x] ?? 0) + 1;
    return (Object.values(c).reduce((a, v) => a + v * v, 0) - n) / (n * (n - 1));
  });
  const pj = cats.map((k) => rows.reduce((a, r) => a + r.filter((x) => x === k).length, 0) / (rows.length * n));
  const Pbar = Pi.reduce((a, b) => a + b, 0) / rows.length;
  const Pe = pj.reduce((a, b) => a + b * b, 0);
  return Pe >= 1 ? null : (Pbar - Pe) / (1 - Pe);
}
function fleissCI(rows: string[][]) {
  const k = fleiss(rows);
  if (k == null) return null;
  const r = rng(7);
  const xs: number[] = [];
  for (let b = 0; b < 2000; b++) {
    const s = rows.map(() => rows[Math.floor(r() * rows.length)]);
    const v = fleiss(s);
    if (v != null) xs.push(v);
  }
  xs.sort((a, b) => a - b);
  return { kappa: k, lo: xs[Math.floor(xs.length * 0.025)], hi: xs[Math.floor(xs.length * 0.975)] };
}
const majority = (ls: string[]) => {
  const c: Record<string, number> = {};
  for (const x of ls) c[x] = (c[x] ?? 0) + 1;
  const top = Object.entries(c).sort((a, b) => b[1] - a[1]);
  return top[0][1] >= 2 ? top[0][0] : "NO_MAJORITY";
};

const key = JSON.parse(readFileSync(P("data/private/audit-key.json"), "utf8"));
const truth = new Map<string, string>([...key.dead.map((d: any) => [d.mint, d.cause]), ...key.controls.map((m: string) => [m, "ALIVE_CONTROL"])]);
const lines = readFileSync(P("private/audit/results.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const byMint = new Map<string, any[]>();
for (const r of lines) (byMint.get(r.mint) ?? byMint.set(r.mint, []).get(r.mint)!).push(r);
const complete = [...byMint.entries()].filter(([, v]) => v.length >= 3).map(([m, v]) => ({ mint: m, audits: v.slice(0, 3) }));

const rows = complete.map(({ mint, audits }) => {
  const cl = truth.get(mint)!;
  const ls = audits.map(label);
  const maj = majority(ls);
  const clLabel = cl === "ALIVE_CONTROL" ? "ALIVE" : cl;
  return { mint, classifier: clLabel, control: cl === "ALIVE_CONTROL", auditors: ls, majority: maj, agreeMajority: maj === clLabel, agreeCount: ls.filter((x) => x === clLabel).length, reasons: audits.map((a) => ({ confidence: a.confidence, reason: a.reason })) };
});
const dead = rows.filter((r) => !r.control);
const ctl = rows.filter((r) => r.control);
const pair = (xs: any[], f: (r: any) => string) => {
  const c: Record<string, number> = {};
  for (const r of xs) {
    const k = `${r.classifier} -> ${f(r)}`;
    c[k] = (c[k] ?? 0) + 1;
  }
  return Object.entries(c).sort((a, b) => b[1] - a[1]).map(([pairKey, n]) => ({ pair: pairKey, n }));
};
const causes = [...new Set(dead.map((r) => r.classifier))].sort();
const perCause = causes.map((c) => {
  const xs = dead.filter((r) => r.classifier === c);
  const ag = xs.filter((r) => r.agreeMajority).length;
  const any = xs.filter((r) => r.agreeCount >= 1).length;
  return { cause: c, n: xs.length, majorityAgrees: ag, majorityAgreement: wilson(ag, xs.length), atLeastOneAuditorAgrees: any };
});
const agreeAll = dead.filter((r) => r.agreeMajority).length;
const deadCalledAlive = dead.filter((r) => r.majority === "ALIVE").length;
const ctlCalledDead = ctl.filter((r) => r.majority !== "ALIVE").length;
const misses = [...dead.filter((r) => !r.agreeMajority), ...ctl.filter((r) => !r.agreeMajority)];
const out = {
  label: "Blind audit by three independent AI agents (not humans) reading raw evidence bundles with no classifier label",
  generatedAt: new Date().toISOString(),
  casesScored: rows.length,
  deadCasesScored: dead.length,
  controlsScored: ctl.length,
  overall: { majorityAgreement: wilson(agreeAll, dead.length), agreeingCases: agreeAll, auditorsCalledAliveOnDeadCase: deadCalledAlive, noMajority: dead.filter((r) => r.majority === "NO_MAJORITY").length },
  controls: { n: ctl.length, majorityCalledDead: ctlCalledDead, calledDeadRate: wilson(ctlCalledDead, ctl.length), calledDeadList: ctl.filter((r) => r.majority !== "ALIVE").map((r) => ({ mint: r.mint, auditors: r.auditors, reasons: r.reasons })) },
  perCause,
  fleissKappaAllLabels: fleissCI(rows.map((r) => r.auditors)),
  fleissKappaDeadCauseOnly: fleissCI(dead.filter((r) => r.auditors.every((x) => x !== "ALIVE")).map((r) => r.auditors)),
  confusionClassifierToAuditorMajority: pair(rows, (r) => r.majority),
  missesFirst: misses,
  allCases: rows,
  caveats: ["The auditors are AI agents, not humans. Their agreement with the classifier shows the rules are readable and consistent, not that they match ground truth.", "The sample is stratified by the classifier's cause, so overall agreement is not a cohort-wide accuracy figure."],
};
writeFileSync(P("data/public/v1/audit.json"), JSON.stringify(out, null, 1));
console.log(JSON.stringify({ n: rows.length, overall: out.overall, controls: out.controls, kappa: out.fleissKappaAllLabels }, null, 1));
