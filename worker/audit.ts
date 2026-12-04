/**
 * Blind audit sample and evidence bundles.
 *  freeze:  after classify. Pick 120 dead cases by a seeded sha256 order, stratified by the classifier's cause (floor 8 per cause where
 *           the cause has that many, remainder proportional), plus 20 of the frozen alive controls (gold set B). Writes the public
 *           manifest gold/audit-sample.json (mints, allocation; NO per-case cause) and docs/audit-manifest.json with its sha256.
 *           The per-case classifier cause goes to data/private/audit-key.json, which auditors never see.
 *  bundles: private/audit/bundles/<mint>.json holding raw facts only, the rule text, and no classifier label, cause or verdict.
 * Usage: tsx worker/audit.ts freeze | bundles
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { CAUSES, CAUSE_ORDER } from "../src/core/causes";
import { extract } from "../src/core/rules/features";
import { getJSON } from "../src/core/storage";
import type { Evidence } from "../src/core/types";
import { examineToken, type PoolRef } from "./examine-lib";
import { ROOT, iso, makeClient, nowSec, pool, storage } from "./lib";

const SEED = "morgue-audit-v1";
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const P = (f: string) => path.join(ROOT, f);
const lf = (f: string) => readFileSync(P(f), "utf8").replace(/\r\n/g, "\n");
const DAY = 86400;

function freeze() {
  const idx = JSON.parse(readFileSync(P("data/public/v1/index.json"), "utf8"));
  const cases: any[] = idx.cases.filter((c: any) => !c.pending);
  const cause = (c: any) => (c.status === "undetermined" ? "U" : c.code);
  const by = new Map<string, any[]>();
  for (const c of cases) (by.get(cause(c)) ?? by.set(cause(c), []).get(cause(c))!).push(c);
  const TOTAL = 120;
  const causes = [...by.keys()].sort();
  const alloc: Record<string, number> = {};
  let used = 0;
  for (const k of causes) {
    alloc[k] = Math.min(8, by.get(k)!.length);
    used += alloc[k];
  }
  let rest = TOTAL - used;
  const room = causes.map((k) => ({ k, room: by.get(k)!.length - alloc[k] }));
  const roomTotal = room.reduce((a, r) => a + r.room, 0);
  const extra: Record<string, number> = {};
  let given = 0;
  for (const r of room) {
    extra[r.k] = Math.floor((rest * r.room) / Math.max(1, roomTotal));
    given += extra[r.k];
  }
  // hand out the rounding remainder by largest room
  for (const r of [...room].sort((a, b) => b.room - a.room)) {
    if (given >= rest) break;
    if (extra[r.k] < r.room) {
      extra[r.k]++;
      given++;
    }
  }
  for (const k of causes) alloc[k] += extra[k];
  const picks: any[] = [];
  for (const k of causes) {
    const xs = [...by.get(k)!].sort((a, b) => (sha(SEED + a.mint) < sha(SEED + b.mint) ? -1 : 1)).slice(0, alloc[k]);
    for (const x of xs) picks.push({ mint: x.mint, cause: k });
  }
  const controls = JSON.parse(readFileSync(P("gold/setB-controls.json"), "utf8")).controls
    .map((c: any) => c.mint)
    .sort((a: string, b: string) => (sha(SEED + a) < sha(SEED + b) ? -1 : 1))
    .slice(0, 20);
  // the order in the public manifest is the sha order, not grouped by cause, so it leaks nothing
  const mints = [...picks.map((p) => p.mint), ...controls].sort((a, b) => (sha(SEED + "o" + a) < sha(SEED + "o" + b) ? -1 : 1));
  const sample = {
    label: "Blind audit sample, rules v" + idx.rules,
    seed: SEED,
    frozenAt: new Date().toISOString(),
    indexSnapshotAt: idx.snapshotAt,
    rule: "120 dead cases by sha256(seed+mint) within each classifier cause, floor 8 per cause where available, remainder proportional to the cause's remaining cases; plus the first 20 alive controls of gold set B by sha256(seed+mint). The per-case cause is kept private and revealed only at scoring.",
    deadCases: picks.length,
    allocationByClassifierCause: alloc,
    availableByClassifierCause: Object.fromEntries(causes.map((k) => [k, by.get(k)!.length])),
    aliveControls: controls.length,
    mints,
  };
  writeFileSync(P("gold/audit-sample.json"), JSON.stringify(sample, null, 1) + "\n");
  mkdirSync(P("data/private"), { recursive: true });
  writeFileSync(P("data/private/audit-key.json"), JSON.stringify({ dead: picks, controls }, null, 1));
  const man = { label: sample.label, frozenAt: sample.frozenAt, files: [{ path: "gold/audit-sample.json", sha256: sha(lf("gold/audit-sample.json")) }, { path: "worker/audit.ts", sha256: sha(lf("worker/audit.ts")) }], keySha256: sha(readFileSync(P("data/private/audit-key.json"), "utf8")) };
  writeFileSync(P("docs/audit-manifest.json"), JSON.stringify(man, null, 1) + "\n");
  console.log("alloc", alloc, "dead", picks.length, "controls", controls.length, "manifest sha256", sha(JSON.stringify(man, null, 1) + "\n"));
}

const RULES_TEXT = () => {
  const book = lf("gold/codebook.md").split("## Public cases")[0];
  return book + "\n\n---\n\n# Rule changes in v1.1 and thresholds\n\n" + lf("docs/RULES-V1.1.md");
};

function timeline(e: Evidence, f: ReturnType<typeof extract>) {
  const t: { at: string; event: string }[] = [];
  const add = (at: number | null, event: string) => at != null && t.push({ at: iso(at), event });
  add(e.poolCreatedAt, "Pool created");
  if (e.launchpad?.completedAt) add(e.launchpad.completedAt, "Launchpad curve completed (graduation)");
  add(f.peakAt, `Peak daily close ${f.peakClose}`);
  add(f.collapseAt, "Collapse begins (first minute the price is at 10% or less of the peak window)");
  for (const ev of e.liq?.events ?? []) t.push({ at: iso((ev as any).t ?? (ev as any).time ?? 0), event: `Liquidity event ${JSON.stringify(ev)}`.slice(0, 220) });
  add(f.lastBreathAt, "Last day with real trading volume");
  add(e.lastTradeAt, "Last recorded trade");
  return t.sort((a, b) => (a.at < b.at ? -1 : 1));
}

function bundle(e: Evidence, rules: string) {
  const f: any = extract(e);
  // measured facts only: no verdict, no death-test result
  delete f.dead;
  delete f.deadReason;
  delete f.excluded;
  const { solDaily, ...raw } = e as any;
  delete raw._stage;
  return {
    instructions: "See private/audit/README.md. Decide alive or dead, then the cause. Do not look anything up outside this file.",
    snapshotAt: iso(e.snapshotAt),
    raw,
    measured: f,
    timeline: timeline(e, extract(e)),
    solDailyClose: Object.fromEntries(Object.entries(solDaily ?? {}).slice(-200)),
    rules,
  };
}

async function bundles() {
  const sample = JSON.parse(readFileSync(P("gold/audit-sample.json"), "utf8"));
  const key = JSON.parse(readFileSync(P("data/private/audit-key.json"), "utf8"));
  const deadSet = new Set(key.dead.map((d: any) => d.mint));
  const rules = RULES_TEXT();
  const out = P("private/audit/bundles");
  mkdirSync(out, { recursive: true });
  const cg = makeClient("audit-bundles");
  const S = nowSec();
  const solR = await cg.get(`/coins/solana/market_chart?vs_currency=usd&days=240&interval=daily`, { maxAgeSec: DAY });
  const solDaily: Record<number, number> = {};
  for (const [t, p] of solR.body?.prices ?? []) solDaily[Math.floor(t / 1000 / DAY)] = p;
  const ctl = new Map<string, any>((JSON.parse(readFileSync(P("gold/setB-controls.json"), "utf8")).controls as any[]).map((c) => [c.mint, c]));
  await pool(sample.mints as string[], 3, async (m) => {
    let e: Evidence | null = null;
    if (deadSet.has(m)) e = await getJSON<Evidence>(storage, `private/evidence/${m}.json`);
    else {
      const c = ctl.get(m);
      const v = (await cg.get(`/onchain/networks/solana/tokens/multi/${m}?include_inactive_source=true&include=top_pools`, { maxAgeSec: 3600 })).body?.data?.[0]?.attributes;
      const tt = (await cg.get(`/onchain/networks/solana/tokens/${m}/top_traders?traders=max&include_address_label=true`, { maxAgeSec: 6 * 3600 })).body;
      const ref: PoolRef = { pool: c.pool, mint: m, quote: c.quote, dex: c.dex, createdAt: c.createdAt, name: c.name };
      // full examination so a control carries the same fields as a dead case (the death test result is stripped from the bundle)
      e = (await examineToken(cg, S, solDaily, ref, v, tt, { full: true, maxAgeSec: 6 * 3600 })).evidence;
    }
    if (!e) throw new Error("no evidence for " + m);
    e = { ...e, solDaily: (e as any).solDaily ?? solDaily } as Evidence;
    writeFileSync(path.join(out, m + ".json"), JSON.stringify(bundle(e, rules)));
  });
  const readme = `# Audit instructions

You are auditing how a Solana token ended. You are one of three independent auditors; do not try to coordinate. You are given ONE file, private/audit/bundles/<mint>.json. It holds raw facts read from the Coingecko onchain API (daily and minute candles, holders, top traders, liquidity events, a window of trades), a few measured facts derived from them, a timeline, and the rule text. It holds no label, no cause and no verdict from any system. Do not open any other file in the repository, do not search the web, and do not use any outside knowledge of the token.

Some bundles are tokens that are still trading. Decide that too.

## Output

Return exactly one JSON object and nothing else:

{"mint": "<mint>", "alive": true|false, "cause": "W1"|"W2"|"P"|"D"|"E"|"S"|"F"|"U"|null, "confidence": "low"|"medium"|"high", "reason": "<one line, under 200 characters, describing what the data shows; no words like scam, rug, insider or fraud>"}

- alive: true when the token still trades with real volume and liquidity at the snapshot; then cause must be null.
- alive: false when trading and liquidity have ceased or collapsed for good; then cause is one code from the rule text. Use U when the evidence is missing, contradictory, or fits two causes equally, and name both in the reason.
- Apply the rule text as written. Label the underlying cause, not the speed. "No purchase recorded" means Coingecko shows no buy by that wallet; it may be transfers, not intent.
- Report what the data shows, not intent.
`;
  mkdirSync(P("private/audit"), { recursive: true });
  writeFileSync(P("private/audit/README.md"), readme);
  console.log("bundles", sample.mints.length, "->", out);
}

(process.argv[2] === "bundles" ? bundles() : (() => (freeze(), Promise.resolve()))()).catch((e) => {
  console.error(e);
  process.exit(1);
});
void CAUSES;
void CAUSE_ORDER;
