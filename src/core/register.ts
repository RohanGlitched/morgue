/**
 * The burial register, read from chain and VERIFIED. Anyone can list the register address as a read-only key and write a
 * memo, so a signature that lists the address proves nothing. An entry is counted only when the transaction:
 *  - is finalized, with no error;
 *  - decodes as a pure burial (src/core/burialDecode.ts): burn and close instructions authorised by the one signer,
 *    every close sending its rent to that signer, a Morgue memo, nothing else;
 *  - and the SOL returned is the sum of what the closed accounts held before the transaction (their pre-balances).
 * A verified burial never changes, so each verdict is cached and persisted (GCS on Vercel, a local file otherwise).
 * Totals are computed over every verified signature ever seen, so they never go down; signatures that cannot be fetched
 * right now are fetched gently (one at a time, with retries) and reported as "unchecked", never as lookalikes.
 */
import { address } from "@solana/kit";
import { decodeBurial } from "./burialDecode";
import { rpcFor, type Cluster } from "./solana";
import { getJSON, putJSON, storageFromEnv } from "./storage";

export interface VerifiedBurial {
  sig: string;
  t: number | null;
  wallet: string;
  accounts: number;
  burned: number;
  returned: number;
  memo: string | null;
}
export interface Register {
  /** Latest verified burials, newest first (the rows to show). */
  burials: VerifiedBurial[];
  /** Totals over every verified burial ever seen. */
  totals: { burials: number; accounts: number; wallets: number; sol: number };
  /** Signatures that list the register address but failed verification (counted, never shown as burials). */
  rejected: number;
  /** Signatures that could not be fetched just now (RPC error). Retried on the next load. */
  unchecked: number;
  scanned: number;
}
interface Store {
  verified: Record<string, VerifiedBurial>;
  bad: string[];
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const mem = new Map<string, Store>();
const keyOf = (cluster: Cluster, reg: string) => `private/register-${cluster}-${reg.slice(0, 8)}.json`;

async function load(cluster: Cluster, reg: string): Promise<Store> {
  const k = cluster + reg;
  if (mem.has(k)) return mem.get(k)!;
  let s: Store = { verified: {}, bad: [] };
  try {
    const j = await getJSON<Store>(storageFromEnv(), keyOf(cluster, reg));
    if (j?.verified) s = { verified: j.verified, bad: j.bad ?? [] };
  } catch {
    /* start empty; the chain is the source of truth */
  }
  mem.set(k, s);
  return s;
}
async function save(cluster: Cluster, reg: string, s: Store) {
  try {
    await putJSON(storageFromEnv(), keyOf(cluster, reg), s);
  } catch {
    /* persistence is best effort; the in-memory copy still holds */
  }
}

async function verifyOne(rpc: any, reg: string, s: any): Promise<VerifiedBurial | "bad" | "error"> {
  if (s.err) return "bad";
  let tx: any = null;
  for (let k = 0; k < 3 && !tx; k++) {
    tx = await rpc.getTransaction(s.signature, { encoding: "base64", maxSupportedTransactionVersion: 0, commitment: "finalized" }).send().catch(() => null);
    if (!tx) await sleep(400 * (k + 1));
  }
  if (!tx) return "error";
  if (tx.meta?.err) return "bad";
  const d = decodeBurial(Buffer.from(tx.transaction[0], "base64"));
  if (!d.ok || !d.accountKeys.includes(reg)) return "bad";
  let returned = 0;
  for (const c of d.closes) {
    const k = d.accountKeys.indexOf(c.account);
    if (k < 0) return "bad";
    returned += Number(tx.meta.preBalances[k]);
  }
  return { sig: s.signature, t: s.blockTime ? Number(s.blockTime) : null, wallet: d.feePayer, accounts: d.closes.length, burned: d.burns.length, returned: returned / 1e9, memo: d.memo };
}

export async function readVerifiedRegister(cluster: Cluster, reg: string, show = 40): Promise<Register> {
  const rpc = rpcFor(cluster);
  const store = await load(cluster, reg);
  let sigs: any[] = [];
  let unchecked = 0;
  try {
    sigs = (await rpc.getSignaturesForAddress(address(reg), { limit: 200, commitment: "finalized" }).send()) as any;
  } catch {
    unchecked = 1; // the list itself could not be read: show what is remembered, marked as a lower bound
  }
  const bad = new Set(store.bad);
  let dirty = false;
  const t0 = Date.now();
  for (const s of sigs) {
    if (store.verified[s.signature] || bad.has(s.signature)) continue;
    if (Date.now() - t0 > 20_000) {
      unchecked++; // out of time budget: later loads pick these up
      continue;
    }
    const r = await verifyOne(rpc, reg, s); // one at a time: the free RPC rate-limits parallel bursts
    if (r === "error") unchecked++;
    else if (r === "bad") {
      bad.add(s.signature);
      dirty = true;
    } else {
      store.verified[s.signature] = r;
      dirty = true;
    }
    await sleep(120);
  }
  if (dirty) {
    store.bad = [...bad];
    await save(cluster, reg, store);
  }
  const all = Object.values(store.verified).sort((a, b) => (b.t ?? 0) - (a.t ?? 0));
  return {
    burials: all.slice(0, show),
    totals: { burials: all.length, accounts: all.reduce((a, b) => a + b.accounts, 0), wallets: new Set(all.map((b) => b.wallet)).size, sol: all.reduce((a, b) => a + b.returned, 0) },
    rejected: bad.size,
    unchecked,
    scanned: sigs.length,
  };
}
