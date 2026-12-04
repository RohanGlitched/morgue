/**
 * Supply-path evidence pass: where did the supply of a dead token come from, read from public Solana RPC.
 *
 * Read-only. It only calls read methods (getSignaturesForAddress, getTransaction, getAccountInfo); it never signs or sends.
 * Endpoints are free public nodes: api.mainnet-beta.solana.com (serves old history) and solana-rpc.publicnode.com
 * (pruned to a few days, so it only takes current-state reads). Where a transaction cannot be read, the output says
 * "unreadable" with the reason; nothing is guessed.
 *
 * Usage (from the repo root):
 *   npx tsx worker/chain-supply.ts                       priority list, then newest deaths first, until the time-box
 *   npx tsx worker/chain-supply.ts --deadline-min=120 --k=8
 *   npx tsx worker/chain-supply.ts --mint=<m1>,<m2> --force
 *   npx tsx worker/chain-supply.ts --priority-only
 *   npx tsx worker/chain-supply.ts --index-only          rebuild data/public/v1/supply/index.json from the per-token files
 *
 * Cache: data/private/supply-cache (gitignored). Output: data/public/v1/supply/<mint>.json and index.json.
 * Wording: these files describe behaviour on chain. They do not state intent.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, appendFileSync } from "node:fs";
import path from "node:path";
import { getProgramDerivedAddress, getAddressEncoder, getAddressDecoder, address, getUtf8Encoder } from "@solana/kit";
import { findAssociatedTokenPda } from "@solana-program/token";
import { ROOT, loadEnv } from "./lib";

const OUT = path.join(ROOT, "data/public/v1/supply");
const CACHE = path.join(ROOT, "data/private/supply-cache");
const SCHEMA = 1;
const PUMP = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P";
const TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN22 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const BORING_PROGRAMS = new Set([
  "11111111111111111111111111111111", TOKEN, TOKEN22, "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL",
  "ComputeBudget111111111111111111111111111111", "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr", "Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo",
]);

// ---------------------------------------------------------------- small helpers
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const arg = (k: string) => process.argv.find((a) => a === `--${k}` || a.startsWith(`--${k}=`))?.split("=")[1] ?? (process.argv.includes(`--${k}`) ? "1" : undefined);
const log = (m: string) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${m}`);
const r4 = (x: number) => Math.round(x * 10000) / 10000;
mkdirSync(OUT, { recursive: true });
mkdirSync(CACHE, { recursive: true });

// ---------------------------------------------------------------- RPC with alternating endpoints, rate limits and backoff
interface Ep { name: string; url: string; gapMs: number; nextAt: number; calls: number; limited: number; failed: number; archive: boolean }
const eps: Ep[] = [
  { name: "mainnet-beta", url: "https://api.mainnet-beta.solana.com", gapMs: 340, nextAt: 0, calls: 0, limited: 0, failed: 0, archive: true },
  { name: "publicnode", url: "https://solana-rpc.publicnode.com", gapMs: 300, nextAt: 0, calls: 0, limited: 0, failed: 0, archive: false },
];
let publicnodeFirstSlot = Infinity; // slots below this are not served by publicnode

async function rpcOnce(ep: Ep, method: string, params: any[]): Promise<{ ok: boolean; result?: any; error?: any; status: number }> {
  const at = Math.max(Date.now(), ep.nextAt);
  ep.nextAt = at + ep.gapMs;
  await sleep(at - Date.now());
  ep.calls++;
  const ctl = new AbortController();
  const to = setTimeout(() => ctl.abort(), 45000);
  try {
    const res = await fetch(ep.url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: ctl.signal });
    const text = await res.text();
    if (res.status === 429 || res.status === 403 || res.status >= 500) {
      ep.limited++;
      const ra = Number(res.headers.get("retry-after") || 0);
      ep.nextAt = Math.max(ep.nextAt, Date.now() + (ra > 0 ? ra * 1000 : 1500 + Math.random() * 1500));
      ep.gapMs = Math.min(ep.gapMs * 1.1, 800);
      return { ok: false, status: res.status };
    }
    let j: any;
    try { j = JSON.parse(text); } catch { ep.failed++; return { ok: false, status: res.status }; }
    if (j.error) return { ok: false, error: j.error, status: res.status };
    ep.gapMs = Math.max(ep.name === "mainnet-beta" ? 340 : 300, ep.gapMs * 0.99);
    return { ok: true, result: j.result, status: 200 };
  } catch {
    ep.failed++;
    ep.nextAt = Math.max(ep.nextAt, Date.now() + 3000);
    return { ok: false, status: -1 };
  } finally {
    clearTimeout(to);
  }
}

/** archive: must go to the full-history node. Otherwise endpoints alternate (earliest free slot wins). */
async function rpc(method: string, params: any[], archive: boolean): Promise<{ result?: any; error?: any }> {
  for (let attempt = 0; attempt < 7; attempt++) {
    const pool = archive ? eps.filter((e) => e.archive) : eps;
    const ep = pool.reduce((a, b) => (a.nextAt <= b.nextAt ? a : b));
    const r = await rpcOnce(ep, method, params);
    if (r.ok) return { result: r.result };
    if (r.error) {
      // slot-skipped / ledger-missing / not-available: a real answer, not a retry case
      const c = r.error.code;
      if ([-32007, -32009, -32004, -32001, -32602, -32002].includes(c)) return { error: r.error };
      if (attempt >= 2) return { error: r.error };
    }
    await sleep(500 * 2 ** attempt);
  }
  return { error: { code: -1, message: "rpc retries exhausted" } };
}

// ---------------------------------------------------------------- persistent cache (append-only jsonl, loaded into memory)
const cacheFile = path.join(CACHE, "rpc.jsonl");
const mem = new Map<string, any>();
if (existsSync(cacheFile)) {
  for (const line of readFileSync(cacheFile, "utf8").split("\n")) {
    if (!line) continue;
    try { const o = JSON.parse(line); mem.set(o.k, o.v); } catch { /* torn last line */ }
  }
}
function remember(k: string, v: any) { mem.set(k, v); appendFileSync(cacheFile, JSON.stringify({ k, v }) + "\n"); }

// ---------------------------------------------------------------- RPC views
interface Sig { signature: string; slot: number; blockTime: number | null; err: boolean }
interface SigList { sigs: Sig[]; exhausted: boolean; pages: number; error?: string } // sigs newest first

async function sigsFor(addr: string, maxPages: number): Promise<SigList> {
  const k = `sigs|${addr}|${maxPages}`;
  if (!mem.has(k) && maxPages === 4 && mem.has(`sigs|${addr}|20`)) return mem.get(`sigs|${addr}|20`);
  if (mem.has(k)) return mem.get(k);
  const all: Sig[] = [];
  let before: string | undefined;
  let pages = 0;
  let exhausted = false;
  let error: string | undefined;
  while (pages < maxPages) {
    const p: any = { limit: 1000, commitment: "finalized" };
    if (before) p.before = before;
    const r = await rpc("getSignaturesForAddress", [addr, p], true);
    if (r.error || !Array.isArray(r.result)) { error = r.error?.message ?? "no result"; break; }
    pages++;
    for (const s of r.result) all.push({ signature: s.signature, slot: s.slot, blockTime: s.blockTime ?? null, err: s.err != null });
    if (r.result.length < 1000) { exhausted = true; break; }
    before = r.result[r.result.length - 1].signature;
  }
  // keep only the two ends (oldest 80, newest 40): every consumer reads one end, and the cache stays small
  const kept = all.length > 120 ? [...all.slice(0, 40), ...all.slice(-80)] : all;
  const v: SigList = { sigs: kept, exhausted, pages, ...(error ? { error } : {}) };
  if (!error) remember(k, v); // errors are not cached, so a re-run retries them
  return v;
}

const txWhy = new Map<string, string>();
const why = (sig?: string) => `transaction not returned by the node (pruned or unavailable${sig && txWhy.has(sig) ? "; " + txWhy.get(sig) : ""})`;
export interface CTx {
  sig: string; slot: number; t: number | null; err: boolean; payer: string; signers: string[]; progs: string[];
  tok: { owner: string; pre: number; post: number }[]; // for the mint asked about
  sol: { k: string; pre: number; post: number }[]; // changed lamport balances
  transfers: { src: string; dst: string; lam: number }[]; // system transfers
  migrate: boolean; create: boolean;
}
/** null = unreadable (not returned by the node: pruned, skipped, or unavailable). */
async function getTx(sig: string, mint: string | null): Promise<CTx | null> {
  const k = `tx|${sig}|${mint ?? ""}`;
  if (mem.has(k)) return mem.get(k);
  const r = await rpc("getTransaction", [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "finalized" }], true);
  if (r.error) { txWhy.set(sig, `${r.error.code}: ${String(r.error.message).slice(0, 80)}`); return null; }
  const x = r.result;
  if (!x) { remember(k, null); return null; }
  const msg = x.transaction.message;
  const keys: string[] = msg.accountKeys.map((a: any) => a.pubkey);
  const signers: string[] = msg.accountKeys.filter((a: any) => a.signer).map((a: any) => a.pubkey);
  const ixs: any[] = [...(msg.instructions ?? []), ...(x.meta?.innerInstructions ?? []).flatMap((i: any) => i.instructions)];
  const progs = [...new Set<string>((msg.instructions ?? []).map((i: any) => i.programId))];
  const transfers: CTx["transfers"] = [];
  for (const i of ixs) {
    if (i.program === "system" && i.parsed && (i.parsed.type === "transfer" || i.parsed.type === "transferWithSeed") && transfers.length < 40) {
      transfers.push({ src: i.parsed.info.source, dst: i.parsed.info.destination, lam: Number(i.parsed.info.lamports) });
    }
  }
  const dec = (b: any) => (b.uiTokenAmount.uiAmount != null ? b.uiTokenAmount.uiAmount : Number(b.uiTokenAmount.amount) / 10 ** b.uiTokenAmount.decimals);
  const by = new Map<string, { pre: number; post: number }>();
  if (mint) {
    for (const [lst, f] of [[x.meta?.preTokenBalances ?? [], "pre"], [x.meta?.postTokenBalances ?? [], "post"]] as const) {
      for (const b of lst) {
        if (b.mint !== mint) continue;
        const e = by.get(b.owner) ?? { pre: 0, post: 0 };
        e[f] += dec(b);
        by.set(b.owner, e);
      }
    }
  }
  const sol: CTx["sol"] = [];
  if (!mint) {
    const pre = x.meta?.preBalances ?? [], post = x.meta?.postBalances ?? [];
    for (let i = 0; i < keys.length && sol.length < 60; i++) if (pre[i] !== post[i]) sol.push({ k: keys[i], pre: pre[i], post: post[i] });
  }
  const logs: string[] = x.meta?.logMessages ?? [];
  const v: CTx = {
    sig, slot: x.slot, t: x.blockTime ?? null, err: x.meta?.err != null, payer: keys[0], signers, progs,
    tok: [...by.entries()].map(([owner, e]) => ({ owner, ...e })), sol, transfers,
    migrate: logs.some((l) => l.includes("Instruction: Migrate")), create: logs.some((l) => l.includes("Instruction: Create")),
  };
  remember(k, v);
  return v;
}

async function accountInfo(addr: string): Promise<any | null | undefined> {
  const k = `acct|${addr}`;
  if (mem.has(k)) return mem.get(k);
  const r = await rpc("getAccountInfo", [addr, { encoding: "base64", commitment: "finalized" }], false); // current state: either node
  if (r.error) return undefined;
  const v = r.result?.value ?? null;
  remember(k, v);
  return v;
}

async function mintInfo(mint: string): Promise<{ program: string; supply: number; decimals: number } | null> {
  const k = `mint|${mint}`;
  if (mem.has(k)) return mem.get(k);
  const r = await rpc("getAccountInfo", [mint, { encoding: "jsonParsed", commitment: "finalized" }], false);
  const v = r.result?.value;
  if (!v?.data?.parsed?.info) return null;
  const o = { program: v.owner as string, supply: Number(v.data.parsed.info.supply) / 10 ** v.data.parsed.info.decimals, decimals: v.data.parsed.info.decimals as number };
  remember(k, o);
  return o;
}

// ---------------------------------------------------------------- addresses
const enc = getAddressEncoder();
const dec58 = getAddressDecoder();
async function curvePda(mint: string): Promise<string> {
  const [pda] = await getProgramDerivedAddress({ programAddress: address(PUMP), seeds: [getUtf8Encoder().encode("bonding-curve"), enc.encode(address(mint))] });
  return pda;
}
async function ata(owner: string, mint: string, program: string): Promise<string> {
  const [a] = await findAssociatedTokenPda({ owner: address(owner), mint: address(mint), tokenProgram: address(program) });
  return a;
}

// ---------------------------------------------------------------- subjects (what we know about a token before touching the chain)
interface Wallet { address: string; realized: number; buyCount: number; sellCount: number; noBuyRecorded: boolean }
interface Subject {
  mint: string; caseNo: string | null; symbol: string; origin: string; dex: string; pool: string | null; bornAt: number | null; diedAt: number | null;
  wallets: Wallet[]; developer: string | null; profit: number | null;
}
function loadSubject(mint: string): Subject | null {
  const cf = path.join(ROOT, "data/public/v1/cases", `${mint}.json`);
  if (existsSync(cf)) {
    const c = JSON.parse(readFileSync(cf, "utf8"));
    return {
      mint, caseNo: c.caseNo, symbol: c.symbol, origin: c.origin, dex: c.dex, pool: c.pool, bornAt: c.bornAt ?? null, diedAt: c.diedAt ?? null,
      wallets: (c.wallets ?? []).map((w: any) => ({ address: w.address, realized: w.realized, buyCount: w.buyCount, sellCount: w.sellCount, noBuyRecorded: !!w.noBuyRecorded })),
      developer: c.developer?.address ?? null, profit: c.money?.profit ?? null,
    };
  }
  const ef = path.join(ROOT, "data/private/evidence", `${mint}.json`);
  if (existsSync(ef)) {
    const e = JSON.parse(readFileSync(ef, "utf8"));
    const cu = e.launchpad?.completedAt ?? (e.poolCreatedAt ? Number(e.poolCreatedAt) : null);
    return {
      mint, caseNo: null, symbol: e.symbol ?? "?", origin: mint.endsWith("pump") ? "pumpfun" : "other", dex: e.dex ?? "?", pool: e.pool ?? null, bornAt: cu, diedAt: null,
      wallets: (e.traders ?? []).map((w: any) => ({ address: w.address, realized: w.realized, buyCount: w.buyCount, sellCount: w.sellCount, noBuyRecorded: w.buyCount === 0 })),
      developer: e.info?.developer ?? null, profit: null,
    };
  }
  return null;
}

// recurring wallets across the published cohort
const recurrence = new Map<string, number>();
(function loadRecurrence() {
  const dir = path.join(ROOT, "data/public/v1/cases");
  for (const f of readdirSync(dir)) {
    if (!f.endsWith(".json")) continue;
    try {
      const c = JSON.parse(readFileSync(path.join(dir, f), "utf8"));
      for (const w of c.wallets ?? []) recurrence.set(w.address, (recurrence.get(w.address) ?? 0) + 1);
    } catch { /* skip */ }
  }
})();
const botClass = (n: number) => (n >= 100 ? "heavy" : n >= 10 ? "recurring" : "none");

// ---------------------------------------------------------------- analysis pieces
const solscan = (sig: string) => `https://solscan.io/tx/${sig}`;

interface Buyer { owner: string; tokens: number; share: number; tx: string; slot: number; creator?: boolean }
interface Window {
  readable: boolean; reason?: string; slot?: number; tx?: string; t?: number | null;
  sameSlot?: { buyers: number; share: number; list: Buyer[] };
  within3Slots?: { buyers: number; share: number };
  txsRead?: number; txsUnreadable?: number; capped?: boolean; source?: string;
}

/** Buyers in a slot window: owners whose balance of the mint rose in a tx where tokens came from `venues` or a non-signing vault. */
function buyersIn(txs: CTx[], venues: Set<string>, supply: number, creator: string | null): Buyer[] {
  const best = new Map<string, Buyer>();
  for (const x of txs) {
    if (x.err) continue;
    const dn = x.tok.filter((o) => o.post - o.pre < -1e-9);
    for (const o of x.tok) {
      const d = o.post - o.pre;
      if (d <= 1e-9 || venues.has(o.owner)) continue;
      const fromVenue = dn.some((s) => venues.has(s.owner) || !x.signers.includes(s.owner));
      if (!fromVenue) continue; // a plain transfer is not a buy
      const prev = best.get(o.owner);
      const tokens = (prev?.tokens ?? 0) + d;
      best.set(o.owner, { owner: o.owner, tokens, share: supply > 0 ? tokens / supply : 0, tx: prev?.tx ?? x.sig, slot: prev?.slot ?? x.slot, ...(o.owner === creator ? { creator: true } : {}) });
    }
  }
  return [...best.values()].sort((a, b) => b.tokens - a.tokens);
}

async function readTxs(sigs: Sig[], mint: string, cap: number): Promise<{ txs: CTx[]; unreadable: number; capped: boolean }> {
  const live = sigs.filter((s) => !s.err);
  const take = live.slice(0, cap);
  const out = await mapLimit(take, 3, (s) => getTx(s.signature, mint));
  const txs = out.filter((x): x is CTx => !!x);
  return { txs, unreadable: out.length - txs.length, capped: live.length > cap };
}

async function mapLimit<T, R>(items: T[], n: number, f: (x: T) => Promise<R>): Promise<R[]> {
  const res: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const j = i++; res[j] = await f(items[j]); }
  }));
  return res;
}

function summariseWindow(txs: CTx[], slot0: number, venues: Set<string>, supply: number, creator: string | null) {
  const same = buyersIn(txs.filter((x) => x.slot === slot0), venues, supply, creator);
  const near = buyersIn(txs.filter((x) => x.slot >= slot0 && x.slot <= slot0 + 3), venues, supply, creator);
  return {
    sameSlot: { buyers: same.length, share: r4(same.reduce((a, b) => a + b.share, 0)), list: same.slice(0, 12).map((b) => ({ ...b, share: r4(b.share), tokens: Math.round(b.tokens) })) },
    within3Slots: { buyers: near.length, share: r4(near.reduce((a, b) => a + b.share, 0)) },
  };
}

// ---------------------------------------------------------------- Coingecko fallback for the pool-open window (only when RPC is unreadable)
let cgClient: any = null;
const cgCounter = path.join(CACHE, "cg-calls.txt");
const cgUsed = () => (existsSync(cgCounter) ? Number(readFileSync(cgCounter, "utf8")) || 0 : 0);
async function cgPoolOpen(s: Subject, supply: number): Promise<Window | null> {
  if (!s.bornAt || cgUsed() >= 3000) return null;
  try {
    if (!cgClient) { const { makeClient } = await import("./lib"); cgClient = makeClient("supply"); cgClient.callCap = 100000; }
    const q = new URLSearchParams({ from: String(s.bornAt - 60), to: String(s.bornAt + 240), per_page: "100" });
    const r = await cgClient.get(`/onchain/networks/solana/tokens/${s.mint}/trades/range?${q}`);
    writeFileSync(cgCounter, String(cgUsed() + (r.cached ? 0 : 1)));
    const data: any[] = r.body?.data ?? [];
    if (!data.length) return null;
    const tr = data.map((d) => d.attributes).filter((a) => a.kind === "buy").sort((a, b) => Number(a.block_number) - Number(b.block_number));
    if (!tr.length) return null;
    const b0 = Number(tr[0].block_number);
    const by = new Map<string, number>();
    for (const a of tr.filter((a) => Number(a.block_number) <= b0 + 3)) by.set(a.tx_from_address, (by.get(a.tx_from_address) ?? 0) + Number(a.to_token_amount || 0));
    const list = [...by.entries()].map(([owner, tokens]) => ({ owner, tokens: Math.round(tokens), share: r4(tokens / supply), tx: tr.find((a) => a.tx_from_address === owner)!.tx_hash, slot: b0 }));
    return {
      readable: true, source: "coingecko trades/range (RPC unreadable)", slot: b0, tx: tr[0].tx_hash, t: null,
      sameSlot: { buyers: list.length, share: r4(list.reduce((a, b) => a + b.share, 0)), list: list.slice(0, 12) }, within3Slots: { buyers: list.length, share: r4(list.reduce((a, b) => a + b.share, 0)) },
    };
  } catch { return null; }
}

// ---------------------------------------------------------------- the per-token pass
interface Inbound { kind: string; tx?: string; t?: number | null; source?: string; tokens?: number; shareOfSupply?: number; secondsAfterPoolOpen?: number | null; viaProgram?: boolean; reason?: string }
interface Funder { status: "traced" | "unreadable" | "skipped"; address?: string; tx?: string; sol?: number; t?: number | null; reason?: string }

async function firstInbound(w: Wallet, s: Subject, mint: string, mi: { program: string; supply: number }, venues: Set<string>, poolOpenT: number | null): Promise<Inbound> {
  const a = await ata(w.address, mint, mi.program);
  const sl = await sigsFor(a, 2);
  if (sl.error) return { kind: "unreadable", reason: `signature lookup failed: ${sl.error}` };
  if (!sl.sigs.length) return { kind: "unreadable", reason: "no history found for this wallet's standard token account (it may have held the token in another account)" };
  if (!sl.exhausted) return { kind: "unreadable", reason: "token account history longer than 2,000 transactions" };
  const oldest = [...sl.sigs].reverse().filter((x) => !x.err).slice(0, 4);
  for (const sg of oldest) {
    const x = await getTx(sg.signature, mint);
    if (!x) return { kind: "unreadable", tx: sg.signature, reason: why(sg.signature) };
    const me = x.tok.find((o) => o.owner === w.address);
    if (!me || me.post - me.pre <= 1e-9) continue;
    const tokens = me.post - me.pre;
    const srcs = x.tok.filter((o) => o.post - o.pre < -1e-9).sort((p, q) => p.post - p.pre - (q.post - q.pre));
    const since = poolOpenT != null && x.t != null ? x.t - poolOpenT : null;
    const other = x.progs.some((p) => !BORING_PROGRAMS.has(p));
    const base = { tx: x.sig, t: x.t, tokens: Math.round(tokens), shareOfSupply: r4(tokens / mi.supply), secondsAfterPoolOpen: since };
    if (!srcs.length) return { kind: "mint_or_unknown", ...base };
    const src = srcs[0].owner;
    if (venues.has(src)) return { kind: src === (await curvePda(mint)) ? "curve_buy" : "pool_buy", source: src, ...base };
    if (!x.signers.includes(src)) return { kind: "pool_buy", source: src, ...base }; // a vault that did not sign: swap-style
    return { kind: "transfer", source: src, viaProgram: other, ...base };
  }
  return { kind: "unreadable", reason: "no inbound token movement found in the oldest transactions of the account" };
}

async function funderOf(w: Wallet): Promise<Funder> {
  if (botClass(recurrence.get(w.address) ?? 0) === "heavy") return { status: "skipped", reason: "recurring wallet (100+ cases): funding not traced" };
  const sl = await sigsFor(w.address, 2);
  if (sl.error) return { status: "unreadable", reason: `signature lookup failed: ${sl.error}` };
  if (!sl.exhausted) return { status: "unreadable", reason: "wallet history longer than 2,000 transactions" };
  const oldest = [...sl.sigs].reverse().filter((x) => !x.err).slice(0, 3);
  if (!oldest.length) return { status: "unreadable", reason: "no history found" };
  for (const sg of oldest) {
    const x = await getTx(sg.signature, null);
    if (!x) return { status: "unreadable", reason: why(sg.signature) };
    const t = x.transfers.filter((q) => q.dst === w.address && q.src !== w.address).sort((a, b) => b.lam - a.lam)[0];
    if (t) return { status: "traced", address: t.src, tx: x.sig, sol: r4(t.lam / 1e9), t: x.t };
    const me = x.sol.find((q) => q.k === w.address);
    if (me && me.post > me.pre) {
      const from = x.sol.filter((q) => q.k !== w.address && q.post < q.pre).sort((a, b) => a.post - a.pre - (b.post - b.pre))[0];
      if (from) return { status: "traced", address: from.k, tx: x.sig, sol: r4((me.post - me.pre) / 1e9), t: x.t };
    }
  }
  return { status: "unreadable", reason: "no inbound SOL in the oldest transactions" };
}

async function processToken(s: Subject, K: number): Promise<any> {
  const notes: string[] = [];
  const out: any = {
    schema: SCHEMA, mint: s.mint, caseNo: s.caseNo, symbol: s.symbol, origin: s.origin, dex: s.dex, pool: s.pool,
    generatedAt: Math.floor(Date.now() / 1000), source: "Solana public RPC (api.mainnet-beta.solana.com) and Coingecko on-chain trades where RPC is unreadable",
  };
  const mi = await mintInfo(s.mint);
  if (!mi) {
    out.coverage = { status: "unreadable", notes: ["mint account not readable (closed, or RPC unavailable)"] };
    return out;
  }
  out.supply = { ui: Math.round(mi.supply), decimals: mi.decimals, program: mi.program === TOKEN22 ? "token-2022" : "token" };
  const venues = new Set<string>();
  if (s.pool) venues.add(s.pool);
  const isPump = s.origin === "pumpfun";
  let curve: string | null = null;
  let curveSigs: SigList | null = null;
  let creator: string | null = null;
  let creatorBasis = "";
  let creationTx: string | null = null;
  let dev: any;

  // 1. bonding curve ledger (pump.fun launches only)
  if (isPump) {
    curve = await curvePda(s.mint);
    venues.add(curve);
    curveSigs = await sigsFor(curve, 8);
    if (curveSigs.error) notes.push(`bonding-curve ledger lookup failed: ${curveSigs.error}`);
  }
  if (curveSigs && curveSigs.sigs.length && curveSigs.exhausted) {
    const asc = [...curveSigs.sigs].reverse().filter((x) => !x.err);
    const first = asc[0];
    const slot0 = first.slot;
    const inWin = asc.filter((x) => x.slot <= slot0 + 3);
    const { txs, unreadable, capped } = await readTxs(inWin, s.mint, 14);
    const ct = txs.find((x) => x.sig === first.signature) ?? null;
    if (ct) { creator = ct.payer; creatorBasis = "creation transaction fee payer"; creationTx = ct.sig; }
    if (!txs.length) {
      out.creation = { readable: false, reason: "creation-slot transactions not returned by the node (pruned or unavailable)", slot: slot0, tx: first.signature };
    } else {
      out.creation = { readable: true, slot: slot0, tx: first.signature, t: first.blockTime, ...summariseWindow(txs, slot0, venues, mi.supply, creator), txsRead: txs.length, txsUnreadable: unreadable, capped };
    }
    // 2. graduation window: the last curve slots before the migration transaction
    const desc = curveSigs.sigs.filter((x) => !x.err);
    let mig: CTx | null = null;
    for (const sg of desc.slice(0, 6)) {
      const x = await getTx(sg.signature, s.mint);
      if (x?.migrate) { mig = x; break; }
    }
    if (mig) {
      const win = desc.filter((x) => x.slot >= mig!.slot - 3 && x.slot <= mig!.slot);
      const { txs: gt, unreadable: gu, capped: gc } = await readTxs(win, s.mint, 14);
      out.graduation = { readable: true, slot: mig.slot, tx: mig.sig, t: mig.t, ...summariseWindow(gt, mig.slot - 3, venues, mi.supply, creator), txsRead: gt.length, txsUnreadable: gu, capped: gc, note: "slots from 3 before the migration slot up to it" };
      // buyers in the final slot only
      const lastSlot = buyersIn(gt.filter((x) => x.slot === mig!.slot || x.slot === mig!.slot - 1), venues, mi.supply, creator);
      out.graduation.lastTwoSlots = { buyers: lastSlot.length, share: r4(lastSlot.reduce((a, b) => a + b.share, 0)) };
    } else {
      out.graduation = { readable: false, reason: "no migration transaction found among the newest curve transactions (token may not have migrated through the curve)" };
    }
  } else if (isPump) {
    out.creation = { readable: false, reason: curveSigs?.error ? "ledger lookup failed" : !curveSigs?.sigs.length ? "no bonding-curve history returned" : "bonding-curve ledger longer than 8,000 transactions: oldest end not reachable" };
    out.graduation = { readable: false, reason: "see creation" };
  }

  // 3. developer check
  const listed = s.developer;
  let onChain: string | null = null;
  let basis = "";
  let strength = "strong";
  if (isPump && curve) {
    const acc = await accountInfo(curve);
    if (acc?.data?.[0]) {
      const buf = Buffer.from(acc.data[0], "base64");
      if (buf.length >= 81) { onChain = dec58.decode(new Uint8Array(buf.subarray(49, 81))); basis = "creator field of the bonding-curve account"; }
    }
    if (!onChain && creator) { onChain = creator; basis = creatorBasis; }
  }
  // 4. pool-open window (all origins)
  let poolOpenT: number | null = null;
  if (s.pool) {
    const ps = await sigsFor(s.pool, 4);
    if (ps.sigs.length && ps.exhausted) {
      const asc = [...ps.sigs].reverse().filter((x) => !x.err);
      const first = asc[0];
      poolOpenT = first.blockTime;
      const inWin = asc.filter((x) => x.slot <= first.slot + 3);
      const { txs, unreadable, capped } = await readTxs(inWin, s.mint, 14);
      if (txs.length) {
        out.poolOpen = { readable: true, slot: first.slot, tx: first.signature, t: first.blockTime, ...summariseWindow(txs, first.slot, venues, mi.supply, creator ?? listed), txsRead: txs.length, txsUnreadable: unreadable, capped };
        if (!isPump) { // pool creator as the developer proxy for launches without a bonding curve
          const ft = txs.find((x) => x.sig === first.signature);
          if (ft) { onChain = ft.payer; basis = "pool-creation transaction fee payer (no bonding curve for this launch path; weaker than the pump.fun check)"; strength = "weak"; creationTx = ft.sig; }
        }
      }
    }
    if (!out.poolOpen) {
      const fb = await cgPoolOpen(s, mi.supply);
      out.poolOpen = fb ?? { readable: false, reason: ps.error ? `pool history lookup failed: ${ps.error}` : !ps.sigs.length ? "no pool history returned" : "pool history longer than 4,000 transactions and the Coingecko window returned nothing" };
    }
  } else {
    out.poolOpen = { readable: false, reason: "no pool recorded" };
  }
  dev = !listed ? { status: "unreadable", listed: null, onChain, basis, reason: "no developer address listed by Coingecko" }
    : !onChain ? { status: "unreadable", listed, onChain: null, basis, reason: "creator could not be read from chain" }
      : { status: onChain === listed ? "match" : "mismatch", listed, onChain, basis, strength, tx: creationTx };
  out.developerCheck = dev;

  // 5. top wallets: first inbound token movement and SOL funder
  const top = [...s.wallets].sort((a, b) => b.realized - a.realized).slice(0, K);
  const sigPoolOpenT = poolOpenT ?? s.bornAt;
  const wallets = await mapLimit(top, 4, async (w) => {
    const inbound = await firstInbound(w, s, s.mint, mi, venues, sigPoolOpenT);
    const funder = await funderOf(w);
    const rc = recurrence.get(w.address) ?? 0;
    return {
      address: w.address, realizedUsd: Math.round(w.realized), noBuyRecorded: w.noBuyRecorded, buys: w.buyCount, sells: w.sellCount,
      recurringCases: rc, bot: botClass(rc), isListedDeveloper: !!listed && w.address === listed, isOnChainCreator: !!onChain && w.address === onChain,
      firstInbound: inbound, funder,
    };
  });
  out.topWallets = wallets;

  // 6. roll-ups
  const readableIn = wallets.filter((w) => w.firstInbound.kind !== "unreadable");
  const sumReal = (l: any[]) => l.reduce((a, w) => a + w.realizedUsd, 0);
  const tr = wallets.filter((w) => w.firstInbound.kind === "transfer");
  const outsideTokens = tr.reduce((a, w) => a + (w.firstInbound.shareOfSupply ?? 0), 0);
  out.outsidePool = {
    walletsChecked: wallets.length, readable: readableIn.length, transfers: tr.length,
    shareOfReadableWallets: readableIn.length ? r4(tr.length / readableIn.length) : null,
    shareOfTopRealizedProfit: sumReal(readableIn) > 0 ? r4(sumReal(tr) / sumReal(readableIn)) : null,
    tokensShareOfSupply: r4(outsideTokens),
    sources: [...new Set(tr.map((w) => w.firstInbound.source))].filter(Boolean),
    note: "First inbound token movement for each top-profit wallet. 'transfer' means the tokens arrived from another wallet that signed, not from the curve or pool. It describes how the tokens arrived, not why.",
  };
  const byF = new Map<string, any[]>();
  for (const w of wallets) if (w.funder.status === "traced" && w.funder.address) byF.set(w.funder.address, [...(byF.get(w.funder.address) ?? []), w]);
  out.funderClusters = [...byF.entries()].filter(([, l]) => l.length >= 2).map(([f, l]) => ({
    funder: f, wallets: l.map((w) => w.address), size: l.length, realizedUsd: sumReal(l), txs: l.map((w) => w.funder.tx),
  })).sort((a, b) => b.size - a.size);
  const byTx = new Map<string, any[]>();
  for (const w of wallets) if (w.firstInbound.tx && w.firstInbound.kind !== "unreadable") byTx.set(w.firstInbound.tx, [...(byTx.get(w.firstInbound.tx) ?? []), w]);
  out.sameTransactionAcquisitions = [...byTx.entries()].filter(([, l]) => l.length >= 2).map(([tx, l]) => ({ tx, wallets: l.map((w) => w.address) }));
  const botW = wallets.filter((w) => w.bot !== "none");
  const tracedF = wallets.filter((w) => w.funder.status === "traced").length;
  const allRealized = sumReal(wallets) || 1;
  out.botFlags = { recurringWallets: botW.length, share: r4(sumReal(botW) / allRealized), threshold: "recurring = appears in 10 or more cases of the cohort; heavy = 100 or more" };
  out.summary = {
    bundleShareCreation: out.creation?.readable ? out.creation.sameSlot.share : null,
    bundleShareCreationWithin3Slots: out.creation?.readable ? out.creation.within3Slots.share : null,
    bundleShareGraduation: out.graduation?.readable ? out.graduation.within3Slots.share : null,
    bundleShareGraduationLastTwoSlots: out.graduation?.readable ? out.graduation.lastTwoSlots.share : null,
    bundleSharePoolOpen: out.poolOpen?.readable ? out.poolOpen.sameSlot.share : null,
    outsidePoolShareOfTopProfit: out.outsidePool.shareOfTopRealizedProfit,
    outsidePoolShareOfWallets: out.outsidePool.shareOfReadableWallets,
    largestFunderCluster: out.funderClusters[0]?.size ?? 0,
    largestFunderClusterProfitUsd: out.funderClusters[0]?.realizedUsd ?? 0,
    developerCheck: dev.status,
    recurringShareOfTopProfit: out.botFlags.share,
  };
  const unr = wallets.filter((w) => w.firstInbound.kind === "unreadable").length;
  if (unr) notes.push(`${unr} of ${wallets.length} top wallets: first inbound token movement unreadable (see each wallet's reason)`);
  const prunedHits = wallets.filter((w) => /pruned/.test(w.firstInbound.reason ?? "") || /pruned/.test(w.funder.reason ?? "")).length;
  if (prunedHits) notes.push(`${prunedHits} wallets hit transactions the node did not return (pruned or unavailable): recorded as unreadable, not guessed`);
  const parts = [out.creation, out.graduation, out.poolOpen].filter(Boolean);
  const okParts = parts.filter((p: any) => p.readable).length;
  out.coverage = {
    status: okParts === parts.length && unr === 0 ? "full" : okParts > 0 || readableIn.length > 0 ? "partial" : "unreadable",
    windowsReadable: `${okParts}/${parts.length}`, walletsInboundReadable: `${readableIn.length}/${wallets.length}`, walletsFunderTraced: `${tracedF}/${wallets.length}`, notes,
  };
  return out;
}

// ---------------------------------------------------------------- finalize: hubs, chain check, aggregates (no chain calls)
/** Funders that are exchange hot wallets. Source: Solscan public account labels, as read by the R2 reviewer on 4 Dec 2026. Extend with care. */
const KNOWN_EXCHANGE_FUNDERS: Record<string, string> = {
  "5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9": "Binance 2",
  "BmFdpraQhkiDQE6SnfG5omcA1VwzqfXrwtNYBwWTymy6": "KuCoin Hot Wallet",
  "iGdFcQoyR2MwbXMHQskhmNsqddZ6rinsipHc4TNSdwu": "Bybit Wallet 10",
};
const HUB_MIN_TOKENS = 3;
const CASES_DIR = path.join(ROOT, "data/public/v1/cases");

function loadRows(): any[] {
  const inCohort = cohortMints();
  const nos = caseNos();
  const files = readdirSync(OUT).filter((f) => f.endsWith(".json") && f !== "index.json");
  const rows: any[] = [];
  for (const f of files) {
    try {
      const r = JSON.parse(readFileSync(path.join(OUT, f), "utf8"));
      r.inCohort = inCohort.has(r.mint);
      if (nos[r.mint]) r.caseNo = nos[r.mint];
      rows.push(r);
    } catch { /* skip */ }
  }
  return rows;
}
const cohortMints = (): Set<string> => new Set<string>((JSON.parse(readFileSync(path.join(ROOT, "data/public/v1/index.json"), "utf8")).cases as any[]).map((c) => c.mint));
const cohortSize = () => cohortMints().size;
const caseNos = (): Record<string, string> => { try { const j = JSON.parse(readFileSync(path.join(ROOT, "data/public/v1/caseno.json"), "utf8")); return j.byMint ?? {}; } catch { return {}; } };

/** Launch-bundle signal from the creation or pool-open slot: share, multi-signer buy transactions, equal-slice buyers. */
function bundledLaunch(r: any): any {
  const win = [r.creation, r.poolOpen].filter((w) => w?.readable && w.sameSlot?.list);
  if (!win.length) return { flag: null, reason: "launch-slot buyers unreadable", slotShare: null, signers: null, evidenceTx: null };
  const w = win.sort((a, b) => b.sameSlot.share - a.sameSlot.share)[0];
  const list: any[] = w.sameSlot.list;
  const skip = r.creation?.tx;
  let maxSigners = 1, evidenceTx: string | null = list[0]?.tx ?? null;
  const multi: string[] = [];
  for (const b of list) {
    const tx = mem.get(`tx|${b.tx}|${r.mint}`) as CTx | null | undefined;
    if (!tx || b.tx === skip) continue;
    if (tx.signers.length >= 2) { multi.push(b.tx); if (tx.signers.length > maxSigners) { maxSigners = tx.signers.length; evidenceTx = b.tx; } }
  }
  const toks = list.map((b) => b.tokens).sort((a, b) => a - b);
  const med = toks[Math.floor(toks.length / 2)] || 0;
  const equal = list.length >= 3 && med > 0 && list.filter((b) => Math.abs(b.tokens - med) / med <= 0.2).length >= 3;
  const share = w.sameSlot.share as number;
  const flag = share >= 0.5 || (share >= 0.2 && (multi.length > 0 || equal));
  return { flag, slotShare: share, buyers: w.sameSlot.buyers, signers: maxSigners, multiSignerBuyTxs: [...new Set(multi)].length, equalSliceBuyers: equal, evidenceTx, window: w === r.creation ? "launch slot (bonding curve)" : "pool-open slot" };
}

function chainCheck(r: any, label: { code: string; status: string } | null): any {
  const sm = r.summary ?? {};
  const wallets = r.topWallets ?? [];
  const nonHub: any[] = r.funderClustersNonHub ?? [];
  const topRealized = wallets.reduce((a: number, w: any) => a + w.realizedUsd, 0) || 1;
  const clusterShare = nonHub[0] ? nonHub[0].realizedUsd / topRealized : 0;
  const bundle = Math.max(sm.bundleShareCreation ?? 0, sm.bundleShareGraduation ?? 0, sm.bundleSharePoolOpen ?? 0);
  const outside = sm.outsidePoolShareOfTopProfit ?? 0;
  const flags: string[] = [];
  if ((sm.bundleShareCreation ?? 0) >= 0.5) flags.push(`${Math.round(sm.bundleShareCreation * 100)}% of supply was bought in the launch slot`);
  else if ((sm.bundleShareGraduation ?? 0) >= 0.5) flags.push(`${Math.round(sm.bundleShareGraduation * 100)}% of supply was bought on the curve just before graduation`);
  if (outside >= 0.5) flags.push(`${Math.round(outside * 100)}% of the top wallets' profit sits with wallets that first received tokens by transfer`);
  if (nonHub[0] && nonHub[0].size >= 3 && clusterShare >= 0.5) flags.push(`${nonHub[0].size} top wallets first funded by one non-exchange address hold ${Math.round(clusterShare * 100)}% of the top wallets' profit`);
  const readable = [sm.bundleShareCreation, sm.bundleShareGraduation, sm.bundleSharePoolOpen, sm.outsidePoolShareOfTopProfit].filter((x) => x != null).length;
  const prePositioned = flags.length > 0;
  const code = label?.code ?? null;
  const base = { labelCode: code, labelStatus: label?.status ?? null, signals: flags, bundleShare: r4(bundle), outsidePoolShare: outside };
  if (!code) return { agreesWithLabel: null, reason: "no Morgue label for this token", ...base };
  if (code === "U") return { agreesWithLabel: null, reason: "label is undetermined", ...base };
  if (readable === 0) return { agreesWithLabel: null, reason: "supply path unreadable for this token", ...base };
  if (code === "P") {
    return prePositioned
      ? { agreesWithLabel: true, reason: `label is pre-held supply; chain read agrees: ${flags[0]}`, ...base }
      : readable >= 2 ? { agreesWithLabel: false, reason: "label is pre-held supply, but no launch-slot bundle, outside-pool transfer or non-exchange funder cluster was found among the readable top wallets", ...base }
        : { agreesWithLabel: null, reason: "label is pre-held supply; too little of the supply path is readable to check it", ...base };
  }
  const strong = (sm.bundleShareCreation ?? 0) >= 0.5 || (sm.bundleShareGraduation ?? 0) >= 0.5 || (nonHub[0] && nonHub[0].size >= 3 && clusterShare >= 0.5);
  if (code === "D") {
    const dc = r.developerCheck?.status;
    if (dc === "mismatch") return { agreesWithLabel: false, reason: "the developer address listed by Coingecko is not the creator read from chain", ...base };
    if (dc === "match" && strong) return { agreesWithLabel: false, reason: `the listed developer matches the creator, but ${flags.join("; ")}: the developer sits inside a launch cluster or bundle, so a developer-only label understates the pattern`, ...base };
    if (dc === "match") return { agreesWithLabel: true, reason: "the listed developer address matches the creator read from chain, and no launch bundle or non-exchange funder cluster was found", ...base };
    return { agreesWithLabel: null, reason: "developer address could not be checked against chain", ...base };
  }
  if (code === "W1" || code === "W2") {
    return strong
      ? { agreesWithLabel: false, reason: `label is liquidity removal, but ${flags.join("; ")}: supply was concentrated at launch, so the removal is not the whole pattern (the removal itself is not read by this pass)`, ...base }
      : { agreesWithLabel: null, reason: "label concerns liquidity removal, which this pass does not read; no launch concentration found", ...base };
  }
  // S, F, E: patterns that assume supply was acquired broadly or early by many
  return prePositioned
    ? { agreesWithLabel: false, reason: `label is ${code}, but ${flags.join("; ")}: it reads as a bundled launch`, ...base }
    : { agreesWithLabel: true, reason: `label is ${code}; no launch-slot bundle, outside-pool transfer majority or non-exchange funder cluster found among the readable top wallets`, ...base };
}

function bootstrap(pairs: [number, number][], B = 2000): { lo: number; hi: number } | null {
  if (pairs.length < 5) return null;
  let seed = 12345;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const vals: number[] = [];
  for (let b = 0; b < B; b++) {
    let n = 0, d = 0;
    for (let i = 0; i < pairs.length; i++) { const p = pairs[Math.floor(rnd() * pairs.length)]; n += p[0]; d += p[1]; }
    vals.push(d > 0 ? n / d : 0);
  }
  vals.sort((a, b) => a - b);
  return { lo: r4(vals[Math.floor(B * 0.025)]), hi: r4(vals[Math.floor(B * 0.975)]) };
}

/** Rewrite every supply file with hub/exchange funder flags, non-hub clusters, the chain check, and return the aggregate. */
function finalize(): { rows: any[]; aggregate: any; hubs: any[] } {
  const rows = loadRows();
  const fc = new Map<string, Set<string>>();
  for (const r of rows) for (const w of r.topWallets ?? []) if (w.funder?.status === "traced") (fc.get(w.funder.address) ?? fc.set(w.funder.address, new Set()).get(w.funder.address)!).add(r.mint);
  const hubSet = new Map<string, number>([...fc.entries()].filter(([, s]) => s.size >= HUB_MIN_TOKENS).map(([a, s]) => [a, s.size]));
  const pairs: [number, number][] = []; // [flagged profit among covered top wallets, case top-50 profit]
  const pairsK: [number, number][] = [];
  let totalCovProfit = 0;
  for (const r of rows) {
    if (!r.topWallets) continue;
    if (!r.inCohort) { writeFileSync(path.join(OUT, `${r.mint}.json`), JSON.stringify(r, null, 1)); continue; } // audit controls and revived tokens: kept, not counted
    const cf = path.join(CASES_DIR, `${r.mint}.json`);
    const c = existsSync(cf) ? JSON.parse(readFileSync(cf, "utf8")) : null;
    // funder flags
    for (const w of r.topWallets) {
      if (w.funder?.status === "traced") {
        const ex = KNOWN_EXCHANGE_FUNDERS[w.funder.address];
        w.funder.hub = ex ? "exchange" : hubSet.has(w.funder.address) ? "hub" : null;
        if (ex) w.funder.label = ex;
        if (w.funder.hub === "hub") w.funder.tokensSeenIn = hubSet.get(w.funder.address);
      }
    }
    const by = new Map<string, any[]>();
    for (const w of r.topWallets) if (w.funder?.status === "traced" && !w.funder.hub) by.set(w.funder.address, [...(by.get(w.funder.address) ?? []), w]);
    const allBy = new Map<string, any[]>();
    for (const w of r.topWallets) if (w.funder?.status === "traced") allBy.set(w.funder.address, [...(allBy.get(w.funder.address) ?? []), w]);
    r.funderClustersWithExchangesAndHubs = [...allBy.entries()].filter(([, l]) => l.length >= 2).map(([f, l]) => ({ funder: f, wallets: l.map((w) => w.address), size: l.length, realizedUsd: l.reduce((a, w) => a + w.realizedUsd, 0), kind: KNOWN_EXCHANGE_FUNDERS[f] ? "exchange" : hubSet.has(f) ? "hub" : "other" })).sort((a, b) => b.size - a.size);
    r.funderClustersNonHub = [...by.entries()].filter(([, l]) => l.length >= 2).map(([f, l]) => ({
      funder: f, wallets: l.map((w) => w.address), size: l.length, realizedUsd: l.reduce((a, w) => a + w.realizedUsd, 0), txs: [...new Set(l.map((w) => w.funder.tx))],
    })).sort((a, b) => b.size - a.size);
    r.funderClustersExcluded = { rule: `exchange hot wallets (known list) and any funder seen across ${HUB_MIN_TOKENS} or more tokens in this dataset`, funders: [...new Set(r.topWallets.filter((w: any) => w.funder?.hub).map((w: any) => `${w.funder.label ?? "hub"}:${w.funder.address}`))] };
    const topReal = r.topWallets.reduce((a: number, w: any) => a + w.realizedUsd, 0) || 1;
    r.funderClusters = r.funderClustersNonHub; // exchanges and hubs are excluded everywhere; the unfiltered list is funderClustersWithExchangesAndHubs
    r.summary.largestFunderCluster = r.funderClustersNonHub[0]?.size ?? 0;
    r.summary.largestFunderClusterProfitUsd = r.funderClustersNonHub[0]?.realizedUsd ?? 0;
    r.summary.largestFunderClusterNonHub = r.funderClustersNonHub[0]?.size ?? 0;
    r.summary.largestFunderClusterNonHubProfitUsd = r.funderClustersNonHub[0]?.realizedUsd ?? 0;
    r.summary.largestFunderClusterNonHubProfitShare = r4((r.funderClustersNonHub[0]?.realizedUsd ?? 0) / topReal);
    // launch-slot and outside-pool wallets
    const launch = new Set<string>([...(r.creation?.sameSlot?.list ?? []), ...(r.poolOpen?.sameSlot?.list ?? [])].map((b: any) => b.owner));
    for (const w of r.topWallets) {
      w.acquiredInLaunchSlot = launch.has(w.address);
      w.acquiredOutsidePool = w.firstInbound?.kind === "transfer";
    }
    r.bundledLaunch = bundledLaunch(r);
    const flagged = r.topWallets.filter((w: any) => w.acquiredInLaunchSlot || w.acquiredOutsidePool);
    const fp = flagged.reduce((a: number, w: any) => a + w.realizedUsd, 0);
    r.summary.launchSlotOrTransferShareOfTopWalletProfit = r4(fp / topReal);
    if (c?.money?.profit > 0) { pairs.push([fp, c.money.profit]); totalCovProfit += c.money.profit; }
    pairsK.push([fp, topReal]);
    r.chainCheck = chainCheck(r, c ? { code: c.verdict?.code, status: c.verdict?.status } : null);
    r.rulesVersion = c?.rules ?? null;
    if (r.botFlags) r.botFlags.threshold = "recurring = appears in 10 or more cases of the cohort; heavy = 100 or more";
    writeFileSync(path.join(OUT, `${r.mint}.json`), JSON.stringify(r, null, 1));
  }
  const sum = (p: [number, number][], i: number) => p.reduce((a, x) => a + x[i], 0);
  const aggregate = {
    definition: "Realized profit of covered top wallets (top 6 to 10 per case, ranked by profit) that first acquired supply in the launch slot or by wallet-to-wallet transfer, divided by the case's top-50 realized profit. A lower bound: the other 40+ wallets are not read.",
    n: pairs.length,
    shareOfTop50Profit: pairs.length ? r4(sum(pairs, 0) / sum(pairs, 1)) : null,
    ci95Bootstrap: bootstrap(pairs),
    shareOfCoveredTopWalletsProfit: pairsK.length ? r4(sum(pairsK, 0) / sum(pairsK, 1)) : null,
    ci95BootstrapCoveredWallets: bootstrap(pairsK),
    bootstrap: "2,000 resamples of cases, ratio of sums",
    version: `chain-agg-v1-n${pairs.length}`,
    coverage: { tokens: rows.filter((r) => r.inCohort).length, ofCohort: cohortSize(), top50ProfitCoveredUsd: Math.round(totalCovProfit) },
  };
  return { rows, aggregate, hubs: [...hubSet.entries()].map(([a, n]) => ({ funder: a, tokens: n, label: KNOWN_EXCHANGE_FUNDERS[a] ?? null })).sort((a, b) => b.tokens - a.tokens).slice(0, 40) };
}

// ---------------------------------------------------------------- index
function buildIndex() {
  const fin = finalize();
  const { aggregate, hubs } = fin;
  const rows = fin.rows.filter((r) => r.inCohort);
  const by = (k: string) => rows.reduce((m: any, r) => { const v = k.split(".").reduce((o: any, p) => o?.[p], r) ?? "none"; m[v] = (m[v] ?? 0) + 1; return m; }, {});
  const num = (f: (r: any) => number | null | undefined) => rows.map(f).filter((x): x is number => typeof x === "number");
  const med = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : null);
  const rec = [...recurrence.entries()].filter(([, n]) => n >= 10).sort((a, b) => b[1] - a[1]);
  const idx = JSON.parse(readFileSync(path.join(ROOT, "data/public/v1/index.json"), "utf8")).cases as any[];
  const totalProfit = idx.reduce((a, c) => a + c.profit, 0);
  const covered = new Set(rows.map((r) => r.mint));
  const covProfit = idx.filter((c) => covered.has(c.mint)).reduce((a, c) => a + c.profit, 0);
  const big = idx.filter((c) => c.profit >= 250000);
  const dcRows = rows.filter((r) => r.developerCheck && r.developerCheck.status !== "unreadable");
  const mis = dcRows.filter((r) => r.developerCheck.status === "mismatch").length;
  const strong = dcRows.filter((r) => r.developerCheck.strength === "strong");
  const misStrong = strong.filter((r) => r.developerCheck.status === "mismatch").length;
  const cc = (v: boolean | null) => rows.filter((r) => r.chainCheck?.agreesWithLabel === v).length;
  const index = {
    schema: SCHEMA, generatedAt: Math.floor(Date.now() / 1000), tokensCovered: rows.length, tokensInCohort: cohortSize(),
    coverage: by("coverage.status"),
    coverageOfCohort: {
      tokens: rows.length, share: r4(rows.length / cohortSize()), top50ProfitShareCovered: r4(covProfit / totalProfit),
      casesWith250kPlusProfit: big.length, of250kPlusCovered: big.filter((c) => covered.has(c.mint)).length,
    },
    windows: {
      creationReadable: rows.filter((r) => r.creation?.readable).length, graduationReadable: rows.filter((r) => r.graduation?.readable).length, poolOpenReadable: rows.filter((r) => r.poolOpen?.readable).length,
      poolOpenFromCoingeckoFallback: rows.filter((r) => /coingecko/.test(r.poolOpen?.source ?? "")).length,
    },
    developerCheck: by("developerCheck.status"),
    developerMismatchRate: {
      mismatch: mis, readable: dcRows.length, rate: dcRows.length ? r4(mis / dcRows.length) : null,
      strongBasisOnly: { mismatch: misStrong, readable: strong.length, rate: strong.length ? r4(misStrong / strong.length) : null },
      note: "readable = the listed developer and an on-chain creator were both available. strong = creator read from the pump.fun bonding-curve account; weak = pool-creation fee payer for other launch paths.",
    },
    chainCheck: { agrees: cc(true), disagrees: cc(false), notChecked: cc(null), note: "see chainCheck in each file; disagreement means the chain read points to launch-slot concentration, outside-pool transfer or a non-exchange funder cluster where the label assumes broad buying" },
    launchSlotOrTransferProfit: aggregate,
    bundledLaunch: { flagged: rows.filter((r) => r.bundledLaunch?.flag === true).length, readable: rows.filter((r) => r.bundledLaunch?.flag != null).length, multiSigner: rows.filter((r) => (r.bundledLaunch?.multiSignerBuyTxs ?? 0) > 0).length, equalSlice: rows.filter((r) => r.bundledLaunch?.equalSliceBuyers).length },
    bundles: {
      creationSameSlotShareMedian: med(num((r) => r.summary?.bundleShareCreation)), tokensWithCreationBundleOver20pct: rows.filter((r) => (r.summary?.bundleShareCreation ?? 0) >= 0.2).length,
      tokensWithCreationBundleOver50pct: rows.filter((r) => (r.summary?.bundleShareCreation ?? 0) >= 0.5).length,
      tokensWithGraduationBundleOver20pct: rows.filter((r) => (r.summary?.bundleShareGraduation ?? 0) >= 0.2).length,
      tokensWithPoolOpenBundleOver20pct: rows.filter((r) => (r.summary?.bundleSharePoolOpen ?? 0) >= 0.2).length,
    },
    outsidePool: {
      tokensWithMeasure: num((r) => r.summary?.outsidePoolShareOfTopProfit).length, medianShareOfTopProfit: med(num((r) => r.summary?.outsidePoolShareOfTopProfit)),
      tokensWhereHalfOrMoreOfTopProfitArrivedByTransfer: rows.filter((r) => (r.summary?.outsidePoolShareOfTopProfit ?? 0) >= 0.5).length,
    },
    funderClusters: {
      note: "exchange hot wallets and funders seen in 3+ tokens are excluded (see sharedFunders); counts below are after that filter",
      tokensWithCluster: rows.filter((r) => (r.summary?.largestFunderClusterNonHub ?? 0) >= 2).length,
      tokensWithClusterOf3Plus: rows.filter((r) => (r.summary?.largestFunderClusterNonHub ?? 0) >= 3).length,
      beforeFilter: { tokensWithCluster: rows.filter((r) => (r.funderClustersWithExchangesAndHubs?.[0]?.size ?? 0) >= 2).length, tokensWithClusterOf3Plus: rows.filter((r) => (r.funderClustersWithExchangesAndHubs?.[0]?.size ?? 0) >= 3).length },
    },
    sharedFunders: hubs,
    exchangeFunderList: { entries: KNOWN_EXCHANGE_FUNDERS, source: "Solscan public account labels (as read on 4 Dec 2026); the data-driven hub rule (3+ tokens) catches the rest" },
    recurringWallets: { threshold: 10, count: rec.length, heavy100Plus: rec.filter(([, n]) => n >= 100).length, top: rec.slice(0, 100).map(([a, n]) => ({ address: a, cases: n, class: botClass(n) })) },
    rpc: { endpoints: eps.map((e) => ({ name: e.name, calls: e.calls, rateLimited: e.limited })), note: "Counts are for the latest run process only. Cache makes re-runs cheaper." },
    tokens: rows.map((r) => ({ mint: r.mint, caseNo: r.caseNo, symbol: r.symbol, coverage: r.coverage?.status, agreesWithLabel: r.chainCheck?.agreesWithLabel ?? null, ...r.summary })).sort((a, b) => String(a.caseNo).localeCompare(String(b.caseNo))),
  };
  writeFileSync(path.join(OUT, "index.json"), JSON.stringify(index));
  return index;
}

// ---------------------------------------------------------------- queue
function queue(): string[] {
  const idx = JSON.parse(readFileSync(path.join(ROOT, "data/public/v1/index.json"), "utf8"));
  const cases: any[] = idx.cases;
  const pref = ["2LSQcd", "CAMJCW", "38Yai6", "AdSJMD", "11mwXY", "5Fmdr7", "2Kfbhu", "FkiJSG", "7oE8o8", "A2LprE", "3Xq3ns"];
  const out: string[] = [];
  const add = (m: string | undefined) => { if (m && !out.includes(m)) out.push(m); };
  for (const p of pref) {
    const c = cases.find((x) => x.mint.startsWith(p));
    if (c) add(c.mint);
    else { const f = existsSync(path.join(ROOT, "data/private/evidence")) ? readdirSync(path.join(ROOT, "data/private/evidence")).find((n) => n.startsWith(p)) : null; if (f) add(f.replace(/\.json$/, "")); }
  }
  [...cases].filter((c) => c.status === "probable").sort((a, b) => b.profit - a.profit).slice(0, 12).forEach((c) => add(c.mint)); // featured on the home page
  // coverage priority: every case whose top-50 profit is $250k or more (about 49% of all profit), biggest first
  [...cases].filter((c) => c.profit >= 250000).sort((a, b) => b.profit - a.profit).forEach((c) => add(c.mint));
  const prio = out.length;
  const ab = path.join(ROOT, "private/audit/bundles");
  if (existsSync(ab)) for (const f of readdirSync(ab)) if (f.endsWith(".json")) add(f.replace(/\.json$/, "")); // mint names only
  [...cases].sort((a, b) => b.diedAt - a.diedAt).forEach((c) => add(c.mint));
  (queue as any).prio = prio;
  return out;
}

async function main() {
  loadEnv();
  if (arg("index-only")) { const i = buildIndex(); log(`index rebuilt: ${i.tokensCovered} tokens`); return; }
  const deadline = Date.now() + Number(arg("deadline-min") ?? 120) * 60000;
  const K = Number(arg("k") ?? 8);
  const force = !!arg("force");
  let list = arg("mint") ? arg("mint")!.split(",") : queue();
  const prio = (queue as any).prio ?? list.length;
  if (arg("priority-only")) list = list.slice(0, prio);
  const max = Number(arg("max") ?? 1e9);
  const t0 = Date.now();
  // publicnode horizon, to document which requests could go to it
  const fa = await rpc("getFirstAvailableBlock", [], false);
  if (typeof fa.result === "number") publicnodeFirstSlot = fa.result;
  log(`queue ${list.length} (priority ${prio}), K=${K}, deadline ${arg("deadline-min") ?? 120} min, cache entries ${mem.size}`);
  let done = 0, skipped = 0, failed = 0, next = 0;
  const lane = async () => {
    for (;;) {
      const at = next++;
      if (at >= list.length || Date.now() > deadline || done >= max) return;
      const mint = list[at];
      const file = path.join(OUT, `${mint}.json`);
      if (!force && existsSync(file)) { try { if (JSON.parse(readFileSync(file, "utf8")).schema === SCHEMA) { skipped++; continue; } } catch { /* redo */ } }
      const s = loadSubject(mint);
      if (!s) { log(`no local data for ${mint}, skipped`); continue; }
      const t1 = Date.now();
      try {
        const o = await processToken(s, at < prio ? K : Math.min(K, 5));
        writeFileSync(file, JSON.stringify(o, null, 1));
        done++;
        const e = eps.map((x) => `${x.name}:${x.calls}/${x.limited}`).join(" ");
        log(`#${done} ${s.symbol} ${mint.slice(0, 6)} ${o.coverage?.status} bundle=${o.summary?.bundleShareCreation ?? "-"} outside=${o.summary?.outsidePoolShareOfTopProfit ?? "-"} dev=${o.developerCheck?.status} ${Math.round((Date.now() - t1) / 1000)}s [${e}]`);
      } catch (e) {
        failed++;
        log(`FAILED ${mint}: ${String(e).slice(0, 200)}`);
      }
      if (done % 10 === 0) buildIndex();
    }
  };
  await Promise.all(Array.from({ length: Number(arg("lanes") ?? 4) }, lane));
  const i = buildIndex();
  log(`finished: ${done} new, ${skipped} cached-skip, ${failed} failed, ${Math.round((Date.now() - t0) / 60000)} min; index ${i.tokensCovered} tokens`);
}

main().catch((e) => { console.error(e); process.exit(1); });
