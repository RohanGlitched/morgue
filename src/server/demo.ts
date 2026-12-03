import "server-only";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  address,
  appendTransactionMessageInstructions,
  createKeyPairSignerFromBytes,
  createKeyPairSignerFromPrivateKeyBytes,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  lamports,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  type Instruction,
  type KeyPairSigner,
} from "@solana/kit";
import { getCreateAccountInstruction, getTransferSolInstruction } from "@solana-program/system";
import * as spl from "@solana-program/token";
import * as t22 from "@solana-program/token-2022";
import { rpcFor, sendSigned } from "@/core/solana";

/**
 * Devnet demo wallet: a judge's browser makes a throwaway keypair, this funds it with a little devnet SOL and
 * three token accounts (two SPL, one Token-2022) of devnet test mints, so the full burial can be tried without
 * a wallet extension. DEVNET ONLY: the funder key is a devnet key with a few tenths of a devnet SOL.
 */
const rpc = rpcFor("devnet");
const FEE_SOL = 3_000_000; // 0.003 devnet SOL for the demo wallet's network fees
const MIN_FUNDER = 40_000_000;

let funderP: Promise<KeyPairSigner> | null = null;
export function funder(): Promise<KeyPairSigner> {
  return (funderP ??= (async () => {
    const env = process.env.MORGUE_DEVNET_FUNDER;
    if (env) return createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(env)));
    const fp = path.join(os.homedir(), ".long-tail", "morgue", "devnet-tester.json");
    if (!existsSync(fp)) throw new Error("no funder");
    return createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(fp, "utf8"))));
  })());
}

const MINTS = [
  { label: "Relic A", program: "spl", amount: 1_234_567_000n },
  { label: "Relic B (Token-2022)", program: "token-2022", amount: 42_000_000n },
  { label: "Relic C", program: "spl", amount: 0n },
] as const;

async function mintSigner(f: KeyPairSigner, i: number) {
  const seed = createHash("sha256").update(`morgue-demo-mint-${i}-`).update(f.address).digest();
  return createKeyPairSignerFromPrivateKeyBytes(new Uint8Array(seed));
}

async function send(payer: KeyPairSigner, ixs: Instruction[]) {
  const { value: bh } = await rpc.getLatestBlockhash().send();
  const msg = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(payer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(bh, m),
    (m) => appendTransactionMessageInstructions(ixs, m),
  );
  const signed = await signTransactionMessageWithSigners(msg);
  const r = await sendSigned("devnet", getBase64EncodedWireTransaction(signed));
  if (!r.ok) throw new Error(r.err ?? "setup failed");
  return r.signature;
}

const programOf = (p: "spl" | "token-2022") => (p === "spl" ? spl.TOKEN_PROGRAM_ADDRESS : t22.TOKEN_2022_PROGRAM_ADDRESS);

export async function funderBalance() {
  const f = await funder();
  return Number((await rpc.getBalance(f.address).send()).value);
}

export async function ensureDemoMints() {
  const f = await funder();
  const out: { mint: string; program: "spl" | "token-2022"; label: string; amount: bigint }[] = [];
  for (const [i, m] of MINTS.entries()) {
    const mk = await mintSigner(f, i);
    const exists = (await rpc.getAccountInfo(mk.address, { encoding: "base64" }).send()).value != null;
    if (!exists) {
      const P: any = m.program === "spl" ? spl : t22;
      const rent = await rpc.getMinimumBalanceForRentExemption(82n).send();
      await send(f, [
        getCreateAccountInstruction({ payer: f, newAccount: mk, lamports: lamports(rent), space: 82n, programAddress: programOf(m.program) }),
        P.getInitializeMint2Instruction({ mint: mk.address, decimals: 6, mintAuthority: f.address, freezeAuthority: null }),
      ]);
    }
    out.push({ mint: mk.address, program: m.program, label: m.label, amount: m.amount });
  }
  return out;
}

export async function provisionDemoWallet(owner: string) {
  const f = await funder();
  if ((await funderBalance()) < MIN_FUNDER) throw new Error("The devnet demo fund is empty. Use your own devnet wallet, or try again later.");
  const mints = await ensureDemoMints();
  const ixs: Instruction[] = [getTransferSolInstruction({ source: f, destination: address(owner), amount: lamports(BigInt(FEE_SOL)) })];
  for (const m of mints) {
    const prog = programOf(m.program);
    const [ata] = await spl.findAssociatedTokenPda({ owner: address(owner), mint: address(m.mint), tokenProgram: prog });
    ixs.push(spl.getCreateAssociatedTokenIdempotentInstruction({ payer: f, ata, owner: address(owner), mint: address(m.mint), tokenProgram: prog }));
    if (m.amount > 0n) {
      const P: any = m.program === "spl" ? spl : t22;
      ixs.push(P.getMintToCheckedInstruction({ mint: address(m.mint), token: ata, mintAuthority: f, amount: m.amount, decimals: 6 }));
    }
  }
  const signature = await send(f, ixs);
  return { signature, mints: mints.map((m) => ({ mint: m.mint, label: m.label, program: m.program })) };
}
