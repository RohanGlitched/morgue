/**
 * POST HOC: agreement of rules v1.2 with the same three AI auditors' labels that were collected against v1.1.
 * The audit sample was frozen and stratified by v1.1 and the auditors never saw a v1.2 label; v1.2 was written after the audit,
 * so this is not a test of v1.2, only a comparison on the same labels. Writes data/public/v1/audit-v12.json.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { wilson } from "../src/core/stats";
import { ROOT } from "./lib";

const J = (f: string) => JSON.parse(readFileSync(path.join(ROOT, f), "utf8"));
const audit = J("data/public/v1/audit.json");
const idx = J("data/public/v1/index.json");
const diff = J("data/public/v1/rules-diff.json");
const v12 = new Map<string, string>(idx.cases.map((c: any) => [c.mint, c.code]));
const excluded = new Set<string>(diff.exclusions.list.map((x: any) => x.mint));
const dead = audit.allCases.filter((r: any) => !r.control);
const rows = dead.map((r: any) => ({ mint: r.mint, v11: r.classifier, v12: v12.get(r.mint) ?? (excluded.has(r.mint) ? "EXCLUDED" : "NOT IN COHORT"), auditors: r.auditors, majority: r.majority }));
const inCohort = rows.filter((r: any) => r.v12 !== "EXCLUDED" && r.v12 !== "NOT IN COHORT");
const ag = (key: "v11" | "v12") => inCohort.filter((r: any) => r[key] === r.majority).length;
const per: Record<string, { n: number; v11agree: number; v12agree: number }> = {};
for (const r of inCohort) {
  const k = r.v12;
  per[k] ??= { n: 0, v11agree: 0, v12agree: 0 };
  per[k].n++;
  if (r.v12 === r.majority) per[k].v12agree++;
}
for (const r of inCohort) {
  const k = r.v11;
  per[k] ??= { n: 0, v11agree: 0, v12agree: 0 };
  if (r.v11 === r.majority) per[k].v11agree++;
}
const pairs: Record<string, number> = {};
for (const r of inCohort) if (r.v12 !== r.majority) pairs[`${r.v12} -> ${r.majority}`] = (pairs[`${r.v12} -> ${r.majority}`] ?? 0) + 1;
const out = {
  label: "POST HOC: rules v1.2 against the auditor labels collected under v1.1",
  caveat: "The auditors read raw evidence plus the v1.1 rule text and never saw a v1.2 label. v1.2 was written after seeing where v1.1 disagreed with them, so agreement here is not an out-of-sample test of v1.2 and is biased upward. The auditors are AI agents, not humans.",
  sampled: dead.length,
  stillInCohort: inCohort.length,
  excluded: rows.filter((r: any) => r.v12 === "EXCLUDED").length,
  agreementV11: { ...wilson(ag("v11"), inCohort.length), k: ag("v11") },
  agreementV12: { ...wilson(ag("v12"), inCohort.length), k: ag("v12") },
  byV12Cause: Object.entries(per).map(([cause, v]) => ({ cause, n: v.n, v12MajorityAgrees: v.v12agree, v11MajorityAgrees: v.v11agree })),
  confusionV12ToAuditorMajority: Object.entries(pairs).sort((a, b) => b[1] - a[1]).map(([pair, n]) => ({ pair, n })),
  rows,
};
writeFileSync(path.join(ROOT, "data/public/v1/audit-v12.json"), JSON.stringify(out, null, 1));
console.log(JSON.stringify({ stillInCohort: out.stillInCohort, v11: out.agreementV11, v12: out.agreementV12, per: out.byV12Cause }, null, 0));
