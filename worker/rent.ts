/**
 * Rent left behind, measured (not estimated). For every admitted case it asks a Solana RPC (read-only, mainnet) for the token
 * accounts that still exist for the mint, in both token programs, and records each account's actual lamports and whether it holds
 * a balance. Closed accounts have already returned their rent, so this is what is still locked today.
 * Output: data/public/v1/rent.json (aggregate and per mint). Public RPC, one request at a time, retries on 429.
 * Usage: tsx worker/rent.ts [--limit=N]
 */
import { getJSON, putJSON } from "../src/core/storage";
import type { IndexEntry } from "../src/core/types";
import { storage } from "./lib";

const RPC = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
const PROGRAMS = { spl: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "token-2022": "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb" };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")));

async function rpc(method: string, params: unknown[]) {
  for (let i = 0; i < 8; i++) {
    try {
      const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(60_000) });
      const j: any = await r.json().catch(() => ({}));
      if (j?.error?.code === 429 || r.status === 429) {
        await sleep(1500 * 2 ** i);
        continue;
      }
      if (j?.error) throw new Error(JSON.stringify(j.error).slice(0, 200));
      return j.result;
    } catch (e) {
      if (i === 7) throw e;
      await sleep(1000 * (i + 1));
    }
  }
}

async function accountsOf(mint: string, program: string, size165: boolean) {
  const filters: any[] = [{ memcmp: { offset: 0, bytes: mint } }];
  if (size165) filters.unshift({ dataSize: 165 });
  const res: any[] = await rpc("getProgramAccounts", [program, { encoding: "base64", dataSlice: { offset: 64, length: 8 }, filters }]);
  return res.map((a) => {
    const buf = Buffer.from(a.account.data[0], "base64");
    return { lamports: Number(a.account.lamports), empty: buf.length >= 8 ? buf.readBigUInt64LE(0) === 0n : false };
  });
}

async function main() {
  const idx = await getJSON<{ cases: IndexEntry[] }>(storage, "public/v1/index.json");
  if (!idx) throw new Error("run classify first");
  const prev = (await getJSON<any>(storage, "public/v1/rent.json")) ?? { perMint: {} };
  const perMint: Record<string, { accounts: number; empty: number; lamports: number; spl: number; t22: number }> = prev.perMint ?? {};
  const todo = idx.cases.filter((c) => !perMint[c.mint]).slice(0, Number(args.limit ?? 1e9));
  let n = 0;
  for (const c of todo) {
    try {
      const a1 = await accountsOf(c.mint, PROGRAMS.spl, true);
      await sleep(400);
      // Token-2022 accounts vary in size, so filter by mint only (data slice keeps the answer small)
      const a2 = await accountsOf(c.mint, PROGRAMS["token-2022"], false);
      const all = [...a1, ...a2];
      perMint[c.mint] = { accounts: all.length, empty: all.filter((x) => x.empty).length, lamports: all.reduce((s, x) => s + x.lamports, 0), spl: a1.length, t22: a2.length };
    } catch (e) {
      console.log("  ! failed", c.mint.slice(0, 8), String(e).slice(0, 120));
    }
    if (++n % 20 === 0) {
      console.log(`  ${n}/${todo.length}`);
      await putJSON(storage, "public/v1/rent.json", { ...summary(perMint), perMint });
    }
    await sleep(400);
  }
  const keep = new Set(idx.cases.map((c) => c.mint));
  for (const m of Object.keys(perMint)) if (!keep.has(m)) delete perMint[m];
  await putJSON(storage, "public/v1/rent.json", { ...summary(perMint), perMint });
  const s = summary(perMint);
  console.log(`rent: ${s.mintsMeasured} mints, ${s.accounts} accounts open, ${(s.lamports / 1e9).toFixed(3)} SOL locked`);
}

function summary(pm: Record<string, { accounts: number; empty: number; lamports: number }>) {
  const v = Object.values(pm);
  return {
    measuredAt: new Date().toISOString(),
    method: "getProgramAccounts on a public Solana RPC, per mint, both token programs; lamports are each account's actual balance today",
    mintsMeasured: v.length,
    accounts: v.reduce((a, x) => a + x.accounts, 0),
    emptyAccounts: v.reduce((a, x) => a + x.empty, 0),
    lamports: v.reduce((a, x) => a + x.lamports, 0),
  };
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
