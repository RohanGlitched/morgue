/**
 * Blind AI rater for the gold set (SPEC §3.6). NOT run in phase 1: it needs a model key and a cost OK.
 *
 * Sees only what a human rater sees: the codebook and one evidence packet (data/public/v1/gold/{id}.json).
 * It never reads gold/key.json, case files or classifier code. Output: gold/ai-rater-{model}.jsonl, one line
 * per packet with { id, code, confidence, reason }. Score it against the adjudicated labels with the same
 * agreement script as rater A and B.
 *
 * Provider: any OpenAI-compatible chat completions endpoint.
 *   AI_RATER_BASE_URL   e.g. https://openrouter.ai/api/v1
 *   AI_RATER_API_KEY
 *   AI_RATER_MODEL
 * Usage:
 *   tsx worker/ai-rater.ts --dry-run        prints prompt size per packet and the total, sends nothing
 *   tsx worker/ai-rater.ts [--only=G001,G002] [--limit=10]
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { getJSON } from "../src/core/storage";
import { loadEnv, ROOT, storage } from "./lib";

loadEnv();
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")));
const DRY = "dry-run" in args;
const CODES = ["W1", "W2", "P", "D", "E", "S", "F", "U"];

/** Thin long series so a packet fits a prompt: keep every k-th point plus the max, min and last. */
function thin(series: [number, number, number][], max = 120) {
  if (!series?.length || series.length <= max) return series ?? [];
  const k = Math.ceil(series.length / max);
  const keep = new Set<number>([0, series.length - 1]);
  let hi = 0,
    lo = 0;
  series.forEach((p, i) => {
    if (i % k === 0) keep.add(i);
    if (p[1] > series[hi][1]) hi = i;
    if (p[1] > 0 && (series[lo][1] <= 0 || p[1] < series[lo][1])) lo = i;
  });
  keep.add(hi).add(lo);
  return [...keep].sort((a, b) => a - b).map((i) => series[i]);
}

function condense(p: any) {
  return {
    ...p,
    dayCloses: thin(p.dayCloses, 150),
    minuteCloses: thin(p.minuteCloses ?? [], 150),
    topTraders: (p.topTraders ?? []).slice(0, 25),
    liquidityEvents: p.liquidityEvents ? { tracked: p.liquidityEvents.tracked, events: (p.liquidityEvents.events ?? []).slice(0, 40) } : null,
    windowSells: p.windowSells ? { ...p.windowSells, trades: [...p.windowSells.trades].sort((a: any, b: any) => b.usd - a.usd).slice(0, 60), totalSells: p.windowSells.trades.length } : null,
    holders: thin((p.holders ?? []).map((h: [number, number]) => [h[0], h[1], 0]), 60).map((h: number[]) => [h[0], h[1]]),
  };
}

async function main() {
  const codebook = await fs.readFile(path.join(ROOT, "gold", "codebook.md"), "utf8");
  const idx = await getJSON<{ packets: string[] }>(storage, "public/v1/gold/index.json");
  if (!idx) throw new Error("run worker/gold.ts first");
  let ids = idx.packets;
  if (args.only) ids = String(args.only).split(",");
  if (args.limit) ids = ids.slice(0, Number(args.limit));

  const system =
    "You label how a dead Solana token died, from raw onchain evidence, following the codebook exactly. " +
    "Reply with JSON only: {\"code\": one of " + JSON.stringify(CODES) + ", \"confidence\": \"low\"|\"medium\"|\"high\", \"reason\": one sentence that cites the data}. " +
    "Describe mechanisms, never intent. Never use the words scam, rug, insider or fraud.\n\n" + codebook;

  const model = process.env.AI_RATER_MODEL || "";
  const out = path.join(ROOT, "gold", `ai-rater-${(model || "model").replace(/[^a-z0-9.-]+/gi, "_")}.jsonl`);
  let totalChars = system.length * ids.length;
  if (!DRY && (!process.env.AI_RATER_BASE_URL || !process.env.AI_RATER_API_KEY || !model)) throw new Error("set AI_RATER_BASE_URL, AI_RATER_API_KEY and AI_RATER_MODEL, or pass --dry-run");

  for (const id of ids) {
    const p = await getJSON<any>(storage, `public/v1/gold/${id}.json`);
    if (!p) continue;
    const user = JSON.stringify(condense(p));
    totalChars += user.length;
    if (DRY) {
      console.log(`${id}: ~${Math.round((system.length + user.length) / 4)} input tokens`);
      continue;
    }
    let row: any = { id, error: null };
    try {
      const r = await fetch(`${process.env.AI_RATER_BASE_URL!.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${process.env.AI_RATER_API_KEY}` },
        body: JSON.stringify({ model, temperature: 0, messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
      });
      const j: any = await r.json();
      const text: string = j?.choices?.[0]?.message?.content ?? "";
      const m = text.match(/\{[\s\S]*\}/);
      const v = m ? JSON.parse(m[0]) : null;
      if (!v || !CODES.includes(v.code)) throw new Error(`unparsable answer: ${text.slice(0, 120)}`);
      row = { id, code: v.code, confidence: v.confidence, reason: v.reason, model, at: new Date().toISOString() };
    } catch (e) {
      row.error = String((e as Error).message);
    }
    await fs.appendFile(out, JSON.stringify(row) + "\n");
    console.log(id, row.code ?? row.error);
  }
  console.log(`${ids.length} packets, ~${Math.round(totalChars / 4)} input tokens in all${DRY ? " (dry run, nothing sent)" : `; wrote ${out}`}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
