/**
 * The burial register, read from chain and VERIFIED. Anyone can list the register address as a read-only key and write a
 * memo, so a signature that lists the address proves nothing. An entry is shown only when the transaction:
 *  - is finalized, with no error;
 *  - decodes as a pure burial (src/core/burialDecode.ts): burn and close instructions authorised by the one signer,
 *    every close sending its rent to that signer, a Morgue memo, nothing else;
 *  - and the SOL returned is the sum of what the closed accounts held before the transaction (their pre-balances),
 *    not a guess from the fee payer's balance.
 */
import { address } from "@solana/kit";
import { decodeBurial } from "./burialDecode";
import { rpcFor, type Cluster } from "./solana";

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
  burials: VerifiedBurial[];
  /** Signatures that list the register address but failed verification (shown as a count, never as burials). */
  rejected: number;
  /** Signatures that could not be fetched just now (RPC error). Not lookalikes: they are retried on the next load. */
  unchecked: number;
  scanned: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const lastGood = new Map<string, Register>();

export async function readVerifiedRegister(cluster: Cluster, reg: string, show = 40): Promise<Register> {
  const r = await readOnce(cluster, reg, show);
  // an RPC hiccup must never show as "no burials" or as lookalikes: keep the last good read
  if (r.unchecked > 0 && r.burials.length === 0) {
    const prev = lastGood.get(cluster + reg);
    if (prev) return { ...prev, unchecked: r.unchecked };
    throw new Error("register could not be checked");
  }
  if (r.unchecked === 0) lastGood.set(cluster + reg, r);
  return r;
}

async function readOnce(cluster: Cluster, reg: string, show: number): Promise<Register> {
  const rpc = rpcFor(cluster);
  const sigs: any[] = (await rpc.getSignaturesForAddress(address(reg), { limit: 150, commitment: "finalized" }).send()) as any;
  const burials: VerifiedBurial[] = [];
  let rejected = 0;
  let unchecked = 0;
  for (let i = 0; i < sigs.length && burials.length < show; i += 10) {
    const batch = sigs.slice(i, i + 10);
    const done = await Promise.all(
      batch.map(async (s): Promise<VerifiedBurial | "bad" | "error"> => {
        if (s.err) return "bad";
        let tx: any = null;
        for (let k = 0; k < 3 && !tx; k++) {
          tx = await rpc.getTransaction(s.signature, { encoding: "base64", maxSupportedTransactionVersion: 0, commitment: "finalized" }).send().catch(() => null);
          if (!tx) await sleep(300 * (k + 1));
        }
        if (!tx) return "error"; // could not fetch: not the same as a failed verification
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
      }),
    );
    for (const r of done) r === "bad" ? rejected++ : r === "error" ? unchecked++ : burials.length < show && burials.push(r);
  }
  return { burials, rejected, unchecked, scanned: sigs.length };
}
