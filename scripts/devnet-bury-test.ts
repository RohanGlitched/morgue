/**
 * Devnet end-to-end test of the bury flow (no mainnet transaction is ever signed here).
 *  1. loads or creates a devnet test wallet and a register address under %USERPROFILE%\.long-tail\morgue\
 *  2. airdrops devnet SOL if needed
 *  3. creates three token accounts: SPL with a balance, Token-2022 with a balance, SPL with zero balance
 *  4. scans them with the same code the graveyard uses, builds the burial with the same builder as /api/bury
 *  5. signs locally with the test key, sends, confirms, and checks that the accounts are closed, the rent came
 *     back and the register address lists the burial (getSignaturesForAddress)
 * Writes data/public/v1/devnet-test.json (public addresses and signatures only).
 */
import { mkdirSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  address,
  appendTransactionMessageInstructions,
  createKeyPairSignerFromBytes,
  createTransactionMessage,
  generateKeyPairSigner,
  getBase64EncodedWireTransaction,
  getTransactionDecoder,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransaction,
  signTransactionMessageWithSigners,
  lamports,
  type KeyPairSigner,
} from "@solana/kit";
import { getCreateAccountInstruction } from "@solana-program/system";
import * as spl from "@solana-program/token";
import * as t22 from "@solana-program/token-2022";
import { buildBurial, ineligible, rpcFor, scanTokenAccounts, sendSigned } from "../src/core/solana";

const DIR = path.join(os.homedir(), ".long-tail", "morgue");
mkdirSync(DIR, { recursive: true });
const rpc = rpcFor("devnet");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function keypairFile(name: string): Promise<KeyPairSigner> {
  const fp = path.join(DIR, name);
  if (existsSync(fp)) return createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(fp, "utf8"))));
  const kp = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey("pkcs8", kp.privateKey));
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey));
  const bytes = new Uint8Array([...pkcs8.slice(-32), ...pub]);
  writeFileSync(fp, JSON.stringify([...bytes]));
  return createKeyPairSignerFromBytes(bytes);
}

async function sendIxs(payer: KeyPairSigner, ixs: any[]) {
  const { value: bh } = await rpc.getLatestBlockhash().send();
  const msg = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(payer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(bh, m),
    (m) => appendTransactionMessageInstructions(ixs, m),
  );
  const signed = await signTransactionMessageWithSigners(msg);
  const r = await sendSigned("devnet", getBase64EncodedWireTransaction(signed));
  if (!r.ok) throw new Error("setup tx failed: " + r.err);
  return r.signature;
}

async function createMintWithAccount(payer: KeyPairSigner, program: "spl" | "token-2022", amount: bigint) {
  const P = program === "spl" ? spl : (t22 as any);
  const programAddress = program === "spl" ? spl.TOKEN_PROGRAM_ADDRESS : t22.TOKEN_2022_PROGRAM_ADDRESS;
  const mint = await generateKeyPairSigner();
  const space = 82n;
  const rent = await rpc.getMinimumBalanceForRentExemption(space).send();
  const [ata] = await spl.findAssociatedTokenPda({ owner: payer.address, mint: mint.address, tokenProgram: programAddress });
  const ixs = [
    getCreateAccountInstruction({ payer, newAccount: mint, lamports: lamports(rent), space, programAddress }),
    P.getInitializeMint2Instruction({ mint: mint.address, decimals: 6, mintAuthority: payer.address, freezeAuthority: null }),
    spl.getCreateAssociatedTokenIdempotentInstruction({ payer, ata, owner: payer.address, mint: mint.address, tokenProgram: programAddress }),
  ];
  if (amount > 0n) ixs.push(P.getMintToCheckedInstruction({ mint: mint.address, token: ata, mintAuthority: payer, amount, decimals: 6 }));
  const sig = await sendIxs(payer, ixs);
  return { mint: mint.address as string, ata: ata as string, sig };
}

async function main() {
  const tester = await keypairFile("devnet-tester.json");
  const register = await keypairFile("devnet-register.json");
  console.log("tester", tester.address, "register", register.address);
  let bal = Number((await rpc.getBalance(tester.address).send()).value);
  if (bal < 0.05e9) {
    try {
      const sig = await rpc.requestAirdrop(tester.address, lamports(1_000_000_000n)).send();
      console.log("airdrop requested", sig);
      for (let i = 0; i < 30; i++) {
        await sleep(1500);
        bal = Number((await rpc.getBalance(tester.address).send()).value);
        if (bal >= 0.05e9) break;
      }
    } catch (e) {
      console.log("Airdrop failed:", String(e).slice(0, 200));
      console.log(`Fund ${tester.address} on devnet (faucet.solana.com) and re-run.`);
      process.exit(2);
    }
  }
  console.log("balance", bal / 1e9, "SOL");
  const made = [
    { label: "Test Relic A (SPL)", ...(await createMintWithAccount(tester, "spl", 1_234_567_000n)) },
    { label: "Test Relic B (Token-2022)", ...(await createMintWithAccount(tester, "token-2022", 42_000_000n)) },
    { label: "Test Relic C (SPL, empty)", ...(await createMintWithAccount(tester, "spl", 0n)) },
  ];
  console.log("created", made.map((m) => m.ata));
  await sleep(2000);
  const before = Number((await rpc.getBalance(tester.address).send()).value);
  const scanned = (await scanTokenAccounts(tester.address, "devnet")).filter((a) => made.some((m) => m.ata === a.pubkey));
  console.log("scanned", scanned.map((a) => `${a.program} ${a.pubkey} ${a.uiAmount} lamports=${a.lamports}`));
  for (const a of scanned) {
    const why = ineligible(a, tester.address);
    if (why) throw new Error("unexpected ineligible: " + why);
  }
  const labels = Object.fromEntries(made.map((m) => [m.mint, m.label]));
  const built = await buildBurial({ owner: tester.address, cluster: "devnet", accounts: scanned, labels, register: register.address, memoCases: scanned.map(() => "devnet-test") });
  console.log("simulation", built.simulation.map((s) => (s.ok ? "ok" : s.err)));
  if (!built.simulation.every((s) => s.ok)) throw new Error("simulation failed: " + JSON.stringify(built.simulation));
  const sigs: string[] = [];
  for (const b64 of built.transactions) {
    const tx = getTransactionDecoder().decode(Buffer.from(b64, "base64"));
    const signed = await signTransaction([tester.keyPair], tx);
    const r = await sendSigned("devnet", getBase64EncodedWireTransaction(signed));
    console.log("burial", r);
    if (!r.ok) throw new Error(r.err ?? "failed");
    sigs.push(r.signature);
  }
  await sleep(2000);
  const after = Number((await rpc.getBalance(tester.address).send()).value);
  const closed = await Promise.all(scanned.map(async (a) => ((await rpc.getAccountInfo(address(a.pubkey)).send()).value == null ? a.pubkey : null)));
  const regSigs: any[] = (await rpc.getSignaturesForAddress(register.address, { limit: 20 }).send()) as any;
  const listed = sigs.every((s) => regSigs.some((x) => x.signature === s));
  const result = {
    ranAt: new Date().toISOString(),
    cluster: "devnet",
    wallet: tester.address,
    register: register.address,
    accounts: scanned.map((a) => ({ account: a.pubkey, mint: a.mint, program: a.program, amount: a.uiAmount, lamports: a.lamports })),
    setupSignatures: made.map((m) => m.sig),
    burialSignatures: sigs,
    memo: built.memo,
    allClosed: closed.every(Boolean),
    lamportsInAccounts: built.lamportsReturned,
    balanceChangeLamports: after - before,
    registerListsBurial: listed,
  };
  console.log(result);
  writeFileSync(path.join(__dirname, "..", "data", "public", "v1", "devnet-test.json"), JSON.stringify(result, null, 1));
  if (!result.allClosed || !listed) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
