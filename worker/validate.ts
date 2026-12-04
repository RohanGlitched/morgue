/**
 * Scores rules v1.1 against the cited public gold cases, as pre-registered (docs/PREREGISTRATION.md).
 * Reads gold/split-public.json, gold/public-cases.json and the evidence stored by worker/gold-public.ts.
 * Writes data/public/v1/validation.json and docs/VALIDATION.md (misses first).
 * The held-out half is scored here, once; re-running reproduces the same numbers from the same evidence and rules.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { CAUSES, CAUSE_ORDER, RULES_VERSION, type VerdictCode } from "../src/core/causes";
import { classify, CAUSE_KEYS, INDICATORS, PRIOR } from "../src/core/rules/classify";
import { extract, T } from "../src/core/rules/features";
import { kappaCI, wilson } from "../src/core/stats";
import { getJSON, putJSON } from "../src/core/storage";
import type { Evidence } from "../src/core/types";
import { ROOT, storage } from "./lib";

const CODES: VerdictCode[] = CAUSE_ORDER;

async function devCounts(): Promise<Map<string, number>> {
  const m = await getJSON<{ stages: Record<string, string> }>(storage, "private/work/manifest-full.json");
  const files = (await storage.list("private/evidence")).filter((f) => !m || m.stages[path.basename(f, ".json")] != null);
  const c = new Map<string, number>();
  for (const f of files) {
    const e = await getJSON<any>(storage, f);
    const d = e?.info?.developer;
    if (d) c.set(d, (c.get(d) ?? 0) + 1);
  }
  return c;
}

function score(rows: any[]) {
  const n = rows.length;
  const hit = rows.filter((r) => r.outcome === "hit").length;
  const soft = rows.filter((r) => r.outcome === "soft hit").length;
  const und = rows.filter((r) => r.rules_code === "U").length;
  const confusion: Record<string, Record<string, number>> = {};
  for (const r of rows) {
    confusion[r.public_code] ??= {};
    confusion[r.public_code][r.rules_code] = (confusion[r.public_code][r.rules_code] ?? 0) + 1;
  }
  const perCause = CODES.map((c) => {
    const truth = rows.filter((r) => r.public_code === c).length;
    const pred = rows.filter((r) => r.rules_code === c).length;
    const tp = rows.filter((r) => r.public_code === c && r.rules_code === c).length;
    return { code: c, publicN: truth, predictedN: pred, tp, recall: truth ? wilson(tp, truth) : null, precision: pred ? wilson(tp, pred) : null };
  });
  const mergeW = (x: string) => (x === "W2" ? "W1" : x);
  const k = kappaCI(rows.map((r) => mergeW(r.public_code)), rows.map((r) => mergeW(r.rules_code)));
  return { n, hits: hit, softHits: soft, undetermined: und, agreement: n ? wilson(hit, n) : null, undeterminedRate: n ? wilson(und, n) : null, kappa: k, confusion, perCause };
}

async function main() {
  const split = JSON.parse(await fs.readFile(path.join(ROOT, "gold", "split-public.json"), "utf8"));
  const cases: any[] = JSON.parse(await fs.readFile(path.join(ROOT, "gold", "public-cases.json"), "utf8"));
  const byMint = new Map(cases.map((c) => [c.mint, c]));
  const dc = await devCounts();
  const rowsFor = async (mints: string[]) => {
    const out: any[] = [];
    for (const m of mints) {
      const e = await getJSON<Evidence>(storage, `private/evidence-gold/${m}.json`);
      if (!e) {
        out.push({ mint: m, error: "evidence missing" });
        continue;
      }
      e.developerTokenCount = e.info?.developer ? dc.get(e.info.developer) ?? 0 : 0;
      const f = extract(e);
      const v = classify(f, "1.1");
      const c = byMint.get(m)!;
      const outcome = v.code === c.public_code && v.status === "probable" ? "hit" : v.top === c.public_code && v.status === "possible" ? "soft hit" : v.code === "U" ? "undetermined" : "miss";
      out.push({
        mint: m,
        symbol: e.symbol,
        public_code: c.public_code,
        public_cause: c.source_cause,
        source_urls: c.source_urls,
        quote: c.quote,
        rules_code: v.code,
        rules_top: v.top,
        status: v.status,
        posterior: v.posterior,
        mechanism: f.mechanism,
        reason: v.reason,
        outcome,
        caseNote: c.mapping_note,
      });
    }
    return out;
  };
  const dev = await rowsFor(split.dev);
  const held = await rowsFor(split.heldOut);
  const out = {
    rules: RULES_VERSION,
    scoredAt: new Date().toISOString(),
    preregistration: "data/public/v1/preregistration.json",
    goldSize: split.eligible,
    candidates: split.candidates,
    eligible: split.eligible,
    split: { dev: split.dev.length, heldOut: split.heldOut.length, seed: split.seed },
    excluded: split.excluded,
    heldOut: { rows: held, ...score(held.filter((r) => !r.error)) },
    dev: { rows: dev, ...score(dev.filter((r) => !r.error)) },
    changesAfterMisses: [] as any[],
    calibrated: { status: "not computed", reason: "A misclassification-matrix correction needs tens of gold cases per cause. The cited public set has too few, so only raw cause fractions are published." },
    taxonomy: [
      { ours: "W1, W2", academic: "Liquidity withdrawal (rug pull)", note: "Liquidity events show the pool emptied; W1 when the remover is the developer address or first provider" },
      { ours: "P", academic: "Pump-and-dump (supply held without a recorded purchase sold into demand)", note: "Coingecko shows no purchase for the selling wallets; this is not proof of coordination" },
      { ours: "E", academic: "Pump-and-dump (early buyers exit)", note: "Wallets that bought at under a tenth of the peak price took the profit" },
      { ours: "D", academic: "Insider or developer dump", note: "Developer address takes a quarter or more of profit or of window sells" },
      { ours: "S, F", academic: "No manipulation identified (market-driven decline)", note: "Fast crowd exit (S) or slow thinning (F)" },
      { ours: "X3 (condition)", academic: "Freeze authority retained", note: "Contributing condition, never a cause on its own" },
      { ours: "X2 (condition)", academic: "Mint authority retained", note: "Contributing condition" },
    ],
    cpt: { causes: CAUSE_KEYS, priors: PRIOR, indicators: INDICATORS.map((d) => ({ id: d.id, label: d.label, source: d.source, p: d.p })), note: "Hand-set from the Dec 2 spikes, unchanged in v1.1, not re-estimated on the gold set (too few cases)." },
    thresholds: T,
    caveat: `The public set is tiny: ${split.candidates} cited cases were found, ${split.eligible} were scorable, ${split.heldOut.length} are held out. This is a spot check against public record, not a measurement of accuracy, and the intervals are very wide.`,
  };
  await putJSON(storage, "public/v1/validation.json", out, true);
  await fs.writeFile(path.join(ROOT, "docs", "VALIDATION.md"), md(out));
  console.log(`held-out n=${held.length}: hits ${out.heldOut.hits}, soft ${out.heldOut.softHits}, undetermined ${out.heldOut.undetermined}`);
  for (const r of held) console.log(r.symbol, r.public_code, "->", r.rules_code, r.status, r.outcome);
}

const pc = (i: any) => (i ? `${(i.value * 100).toFixed(0)}% (${(i.lo * 100).toFixed(0)} to ${(i.hi * 100).toFixed(0)}), n ${i.n}` : "n/a");

function table(rows: any[]) {
  return ["| Token | Public source says | Rules v1.1 says | Outcome |", "|---|---|---|---|", ...rows.map((r) => `| ${r.symbol} (${r.mint.slice(0, 6)}...) | ${r.public_code}: ${r.public_cause.replace(/\|/g, "/")} | ${r.rules_code} (${r.status}); ${r.reason} | ${r.outcome} |`)].join("\n");
}

function md(o: any) {
  const h = o.heldOut;
  const misses = h.rows.filter((r: any) => r.outcome !== "hit");
  return `# Validation of rules v1.${RULES_VERSION.split(".")[1]} against cited public cases

Scored ${o.scoredAt.slice(0, 10)} under the pre-registration in \`docs/PREREGISTRATION.md\` (devnet memo in \`data/public/v1/preregistration.json\`). Misses first.

**Read this first.** ${o.caveat} No label here comes from a model or from Morgue's own classifier.

## Misses and non-hits on the held-out half (n = ${h.n})

${misses.length ? table(misses) : "None: every held-out case was a hit."}

## Held-out result

- Hits (verdict equals the public cause, status probable): ${h.hits} of ${h.n}. Agreement ${pc(h.agreement)} (Wilson 95%).
- Soft hits (top cause matches but status is possible): ${h.softHits}.
- Undetermined verdicts: ${h.undetermined} of ${h.n}, ${pc(h.undeterminedRate)}.
- Cohen's kappa (W1 and W2 merged): ${Number.isFinite(h.kappa.value) ? h.kappa.value.toFixed(2) : "undefined"}${h.kappa.lo == null ? "; no interval (too few cases)" : ` (95% bootstrap ${h.kappa.lo.toFixed(2)} to ${h.kappa.hi.toFixed(2)})`}.

Per cause (public code is the truth; recall = hit rate among cases the public source assigns to that cause):

| Cause | Public n | Predicted n | Recall (Wilson 95%) | Precision (Wilson 95%) |
|---|---|---|---|---|
${h.perCause.filter((p: any) => p.publicN || p.predictedN).map((p: any) => `| ${p.code} ${CAUSES[p.code as VerdictCode].short} | ${p.publicN} | ${p.predictedN} | ${pc(p.recall)} | ${pc(p.precision)} |`).join("\n")}

Confusion matrix (rows public cause, columns rules v1.1): \`${JSON.stringify(h.confusion)}\`

## Development half (n = ${o.dev.n}), for transparency

${table(o.dev.rows)}

## Cases that could not be scored

${o.excluded.map((x: any) => `- ${x.symbol ?? x.mint.slice(0, 8)}: ${x.reason}`).join("\n")}

## Changes after seeing misses

${o.changesAfterMisses.length ? "" : "None. Rules v1.1 are unchanged since the pre-registration."}

## Calibrated cause fractions

${o.calibrated.status}: ${o.calibrated.reason}
`;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
