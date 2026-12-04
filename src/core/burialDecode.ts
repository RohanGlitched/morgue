/**
 * Decode a Morgue burial transaction and check that it does nothing but burn, close and return rent.
 * Isomorphic (browser and server). Used three ways:
 *  - the wallet check decodes every transaction the server returns BEFORE asking the wallet to sign;
 *  - the PUT relay refuses anything that does not pass;
 *  - the burial register only lists transactions that pass, and sums the rent from the closed accounts.
 * No lookup tables, one signer (the owner), and only these instructions: ComputeBudget limit/price,
 * Token or Token-2022 BurnChecked / CloseAccount (destination and owner = the signer), Token-2022
 * HarvestWithheldTokensToMint, and one Memo that starts with "morgue bury v1".
 */
import { getCompiledTransactionMessageDecoder, getTransactionDecoder } from "@solana/kit";

export const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
/** Every Memo program deployment (v1, v3, v4); the builder uses the newest. */
export const MEMO_PROGRAMS = new Set(["Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo", "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr", "Memo4c2pN8afCj432Lb7RMVKi9PbQnnW7ewFFaV3oAH"]);
export const COMPUTE_BUDGET_PROGRAM = "ComputeBudget111111111111111111111111111111";
export const MAX_PRIORITY_MICRO_LAMPORTS = 100_000;
export const MAX_BURIAL_CU = 400_000;

export interface DecodedBurial {
  ok: boolean;
  /** Plain-language reasons the transaction is not a burial. Empty when ok. */
  problems: string[];
  feePayer: string;
  burns: { account: string; mint: string; amountRaw: string; decimals: number; program: "spl" | "token-2022" }[];
  closes: { account: string; destination: string; program: "spl" | "token-2022" }[];
  harvests: number;
  memo: string | null;
  priorityMicroLamports: number | null;
  computeUnitLimit: number | null;
  /** Static account keys, so a caller can map closed accounts to balances. */
  accountKeys: string[];
  /** One line per instruction, in order, for display. */
  lines: string[];
}

const u64 = (d: Uint8Array, o: number) => {
  let v = 0n;
  for (let i = 7; i >= 0; i--) v = (v << 8n) | BigInt(d[o + i]);
  return v;
};
const u32 = (d: Uint8Array, o: number) => (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0;

/** Accepts the wire bytes of a (signed or unsigned) transaction. */
export function decodeBurial(wire: Uint8Array): DecodedBurial {
  const res: DecodedBurial = { ok: false, problems: [], feePayer: "", burns: [], closes: [], harvests: 0, memo: null, priorityMicroLamports: null, computeUnitLimit: null, accountKeys: [], lines: [] };
  const bad = (m: string) => {
    res.problems.push(m);
  };
  let msg: any;
  try {
    const tx = getTransactionDecoder().decode(wire);
    msg = getCompiledTransactionMessageDecoder().decode(tx.messageBytes);
  } catch {
    bad("The transaction could not be read.");
    return res;
  }
  const keys: string[] = msg.staticAccounts.map(String);
  res.accountKeys = keys;
  res.feePayer = keys[0] ?? "";
  if (msg.addressTableLookups?.length) bad("Uses address lookup tables, which a burial never needs.");
  const nSig = msg.header.numSignerAccounts;
  const roSigned = msg.header.numReadonlySignerAccounts;
  const roUnsigned = msg.header.numReadonlyNonSignerAccounts;
  if (nSig !== 1) bad(`Needs ${nSig} signatures; a burial needs only yours.`);
  const isSigner = (i: number) => i < nSig;
  const isWritable = (i: number) => (i < nSig ? i < nSig - roSigned : i < keys.length - roUnsigned);
  const owner = res.feePayer;
  const short = (k: string) => k.slice(0, 4) + "…" + k.slice(-4);

  for (const ix of msg.instructions as any[]) {
    const prog = keys[ix.programAddressIndex];
    const data: Uint8Array = ix.data ? new Uint8Array(ix.data) : new Uint8Array();
    const acc: string[] = (ix.accountIndices ?? []).map((i: number) => keys[i]);
    const idxs: number[] = ix.accountIndices ?? [];
    if (prog === COMPUTE_BUDGET_PROGRAM) {
      if (data[0] === 2 && data.length === 5) {
        res.computeUnitLimit = u32(data, 1);
        if (res.computeUnitLimit > MAX_BURIAL_CU) bad(`Asks for ${res.computeUnitLimit} compute units, above the ${MAX_BURIAL_CU} cap.`);
        res.lines.push(`Set the compute limit to ${res.computeUnitLimit.toLocaleString("en-US")} units`);
      } else if (data[0] === 3 && data.length === 9) {
        const p = u64(data, 1);
        res.priorityMicroLamports = Number(p);
        if (p > BigInt(MAX_PRIORITY_MICRO_LAMPORTS)) bad(`Priority fee of ${p} micro-lamports per unit is above the ${MAX_PRIORITY_MICRO_LAMPORTS} cap.`);
        res.lines.push(`Set the priority fee to ${p} micro-lamports per unit`);
      } else bad("Contains a compute-budget instruction other than limit and price.");
      continue;
    }
    if (MEMO_PROGRAMS.has(prog)) {
      const text = new TextDecoder().decode(data);
      if (res.memo != null) bad("Contains more than one memo.");
      res.memo = text;
      if (!text.startsWith("morgue bury v1")) bad("The memo is not a Morgue burial memo.");
      if (idxs.length) bad("The memo asks for signatures.");
      res.lines.push(`Write the memo "${text}"`);
      continue;
    }
    if (prog === TOKEN_PROGRAM || prog === TOKEN_2022_PROGRAM) {
      const program = prog === TOKEN_PROGRAM ? "spl" : "token-2022";
      const op = data[0];
      if (op === 15 && data.length === 10) {
        // BurnChecked: [account, mint, authority]
        const [account, mint, authority] = acc;
        if (authority !== owner) bad(`A burn is authorised by ${short(authority ?? "?")}, not by you.`);
        const amount = u64(data, 1);
        res.burns.push({ account, mint, amountRaw: amount.toString(), decimals: data[9], program });
        res.lines.push(`Burn the balance of token account ${short(account)} (mint ${short(mint)})`);
        continue;
      }
      if (op === 9 && data.length === 1) {
        // CloseAccount: [account, destination, owner, (extra read-only register key)]
        const [account, destination, closeOwner] = acc;
        if (destination !== owner) bad(`A close sends the rent to ${short(destination ?? "?")}, not to you.`);
        if (closeOwner !== owner) bad("A close is authorised by someone other than you.");
        for (let k = 3; k < idxs.length; k++) if (isSigner(idxs[k]) || isWritable(idxs[k])) bad("A close lists an extra account that is writable or a signer.");
        res.closes.push({ account, destination, program });
        res.lines.push(`Close token account ${short(account)} and send its rent to you`);
        continue;
      }
      if (prog === TOKEN_2022_PROGRAM && op === 26 && data[1] === 4 && data.length === 2) {
        // HarvestWithheldTokensToMint: permissionless, moves fee dust from accounts to the mint
        res.harvests++;
        res.lines.push(`Move withheld transfer-fee dust from ${Math.max(acc.length - 1, 0)} account(s) to the mint (permissionless)`);
        continue;
      }
      bad("Contains a token instruction that is not a burn, close or fee harvest.");
      continue;
    }
    bad(`Calls an unexpected program (${short(prog ?? "?")}).`);
  }

  if (!res.closes.length) bad("Closes no token accounts.");
  const closed = new Set(res.closes.map((c) => c.account));
  if (closed.size !== res.closes.length) bad("Closes the same account twice.");
  for (const b of res.burns) if (!closed.has(b.account)) bad(`Burns ${short(b.account)} but does not close it.`);
  if (res.burns.length > res.closes.length) bad("More burns than closes.");
  res.ok = res.problems.length === 0;
  return res;
}

/** One sentence for the confirm screen. */
export function summarize(d: DecodedBurial): string {
  const h = d.harvests ? `, ${d.harvests} fee-dust harvest${d.harvests === 1 ? "" : "s"}` : "";
  return `${d.burns.length} burn${d.burns.length === 1 ? "" : "s"}, ${d.closes.length} close${d.closes.length === 1 ? "" : "s"}${h}, rent back to you, nothing else`;
}

export interface VerifiedSet {
  ok: boolean;
  problems: string[];
  decoded: DecodedBurial[];
  burns: number;
  closes: number;
  /** Every decoded close account, in order. */
  closedAccounts: string[];
}

/** Check all returned transactions for one wallet. `owner` is the connected wallet. `expectedAccounts`, when given, must equal the closed accounts. */
export function verifyAll(wires: Uint8Array[], owner: string, expectedAccounts?: string[]): VerifiedSet {
  const decoded = wires.map(decodeBurial);
  const problems: string[] = [];
  decoded.forEach((d, i) => d.problems.forEach((p) => problems.push(`Transaction ${i + 1}: ${p}`)));
  decoded.forEach((d, i) => {
    if (d.feePayer && d.feePayer !== owner) problems.push(`Transaction ${i + 1}: the fee payer is ${d.feePayer.slice(0, 4)}…, not your wallet.`);
  });
  const closedAccounts = decoded.flatMap((d) => d.closes.map((c) => c.account));
  if (expectedAccounts) {
    const want = [...expectedAccounts].sort().join(",");
    if (want !== [...closedAccounts].sort().join(",")) problems.push("The accounts these transactions close are not the accounts you chose.");
  }
  return { ok: problems.length === 0 && decoded.length > 0, problems, decoded, burns: decoded.reduce((a, d) => a + d.burns.length, 0), closes: closedAccounts.length, closedAccounts };
}

