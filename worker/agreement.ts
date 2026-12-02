/**
 * Agreement for the gold set (SPEC §3.6). Run after labelling:
 *   tsx worker/agreement.ts                 rater A vs rater B (Cohen's kappa, per-cause confusion)
 *   tsx worker/agreement.ts --score=test    classifier vs gold/adjudicated.csv on the held-out ids, once
 * Writes data/public/v1/validation.json, which the site reads. Misses are listed first.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { putJSON } from "../src/core/storage";
import { ROOT, storage } from "./lib";

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")));

async function readCsv(file: string): Promise<Map<string, string>> {
  const m = new Map<string, string>();
  try {
    const rows = (await fs.readFile(path.join(ROOT, "gold", file), "utf8")).trim().split(/\r?\n/).slice(1);
    for (const r of rows) {
      const [id, , code] = r.split(",");
      if (id && code) m.set(id, code);
    }
  } catch {
    /* missing file */
  }
  return m;
}

function kappa(pairs: [string, string][]) {
  const n = pairs.length;
  if (!n) return { n: 0, agree: null, kappa: null };
  const cats = [...new Set(pairs.flat())];
  const po = pairs.filter(([a, b]) => a === b).length / n;
  const pe = cats.reduce((s, c) => s + (pairs.filter((p) => p[0] === c).length / n) * (pairs.filter((p) => p[1] === c).length / n), 0);
  return { n, agree: po, kappa: pe === 1 ? 1 : (po - pe) / (1 - pe) };
}

async function main() {
  const a = await readCsv("labels-a.csv");
  const b = await readCsv("labels-b.csv");
  const ab: [string, string][] = [...a.keys()].filter((id) => b.has(id)).map((id) => [a.get(id)!, b.get(id)!]);
  const raters = kappa(ab);
  console.log(`raters: n=${raters.n} agree=${raters.agree?.toFixed(3)} kappa=${raters.kappa?.toFixed(3)}`);

  let scored: any = null;
  if (args.score) {
    const split = JSON.parse(await fs.readFile(path.join(ROOT, "gold", "split.json"), "utf8"));
    const key: { id: string; caseNo: string; predicted: string }[] = JSON.parse(await fs.readFile(path.join(ROOT, "gold", "key.json"), "utf8"));
    const gold = await readCsv("adjudicated.csv");
    const ids: string[] = args.score === "train" ? split.train : split.test;
    const rows = ids.filter((id) => gold.has(id)).map((id) => ({ id, caseNo: key.find((k) => k.id === id)?.caseNo, predicted: key.find((k) => k.id === id)?.predicted ?? "U", gold: gold.get(id)! }));
    const fam = (c: string) => (c === "W2" ? "W1" : c);
    const k = kappa(rows.map((r) => [fam(r.predicted), fam(r.gold)]));
    const codes = [...new Set(rows.flatMap((r) => [fam(r.gold), fam(r.predicted)]))].sort();
    const confusion = Object.fromEntries(codes.map((g) => [g, Object.fromEntries(codes.map((p) => [p, rows.filter((r) => fam(r.gold) === g && fam(r.predicted) === p).length]))]));
    const perCause = Object.fromEntries(
      codes.map((c) => {
        const tp = rows.filter((r) => fam(r.gold) === c && fam(r.predicted) === c).length;
        const g = rows.filter((r) => fam(r.gold) === c).length;
        const p = rows.filter((r) => fam(r.predicted) === c).length;
        return [c, { n: g, sensitivity: g ? tp / g : null, ppv: p ? tp / p : null }];
      }),
    );
    // CSMF accuracy (Murray et al. 2014): 1 - sum|true - predicted| / (2 (1 - min true))
    const share = (pick: (r: (typeof rows)[number]) => string) => Object.fromEntries(codes.map((c) => [c, rows.filter((r) => fam(pick(r)) === c).length / Math.max(1, rows.length)]));
    const t = share((r) => r.gold),
      pr = share((r) => r.predicted);
    const minTrue = Math.min(...codes.map((c) => t[c]));
    const csmfAccuracy = rows.length ? 1 - codes.reduce((a, c) => a + Math.abs(t[c] - pr[c]), 0) / (2 * (1 - minTrue)) : null;
    const undetermined = rows.filter((r) => r.predicted === "U").length / Math.max(1, rows.length);
    scored = { set: args.score, ...k, csmfAccuracy, undetermined, perCause, confusion, misses: rows.filter((r) => fam(r.predicted) !== fam(r.gold)), hits: rows.filter((r) => fam(r.predicted) === fam(r.gold)).length };
    console.log(`classifier vs gold (${args.score}): n=${k.n} agree=${k.agree?.toFixed(3)} kappa=${k.kappa?.toFixed(3)}, misses ${scored.misses.length}`);
  }
  await putJSON(storage, "public/v1/validation.json", { at: new Date().toISOString(), raters, classifier: scored });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
