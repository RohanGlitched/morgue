/**
 * Poison-pill test, DEVNET ONLY. A fresh throwaway wallet gets the three demo token accounts PLUS one Token-2022 account
 * whose mint has the Pausable extension and is paused (every burn and close of it fails). The Blink and the site
 * must skip it with a plain reason and still bury the other three. Appends the result to docs/actions-e2e-proof.json.
 * The payer is the local devnet tester key (never printed).
 */
import { readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  address, appendTransactionMessageInstructions, createKeyPairSignerFromBytes, createKeyPairSignerFromPrivateKeyBytes, createTransactionMessage, generateKeyPairSigner,
  getBase64EncodedWireTransaction, getTransactionDecoder, lamports, pipe, setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash, signTransaction, signTransactionMessageWithSigners, type Instruction,
} from "@solana/kit";
import { getCreateAccountInstruction } from "@solana-program/system";
import * as t22 from "@solana-program/token-2022";
import * as spl from "@solana-program/token";
import { rpcFor, scanTokenAccounts, sendSigned } from "../src/core/solana";

const site = (process.argv[2] || "https://morgue-pi.vercel.app").replace(/\/$/, "");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rpc = rpcFor("devnet");

async function send(payer: any, ixs: Instruction[]) {
  const { value: bh } = await rpc.getLatestBlockhash().send();
  const msg = pipe(createTransactionMessage({ version: 0 }), (m) => setTransactionMessageFeePayerSigner(payer, m), (m) => setTransactionMessageLifetimeUsingBlockhash(bh, m), (m) => appendTransactionMessageInstructions(ixs, m));
  const r = await sendSigned("devnet", getBase64EncodedWireTransaction(await signTransactionMessageWithSigners(msg)));
  if (!r.ok) throw new Error(r.err ?? "failed");
  return r.signature;
}

async function main() {
  const payer = await createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(path.join(os.homedir(), ".long-tail", "morgue", "devnet-tester.json"), "utf8"))));
  const signer = await createKeyPairSignerFromPrivateKeyBytes(crypto.getRandomValues(new Uint8Array(32)));
  const owner = signer.address as string;
  const demo = await (await fetch(`${site}/api/demo`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ owner }) })).json();
  if (!demo.ok) throw new Error("demo funding failed");
  // paused Token-2022 mint
  const mint = await generateKeyPairSigner();
  const ext = [{ __kind: "PausableConfig", authority: payer.address, paused: false }] as any;
  const space = BigInt(t22.getMintSize(ext));
  const rent = await rpc.getMinimumBalanceForRentExemption(space).send();
  await send(payer, [
    getCreateAccountInstruction({ payer, newAccount: mint, lamports: lamports(rent), space, programAddress: t22.TOKEN_2022_PROGRAM_ADDRESS }),
    t22.getInitializePausableConfigInstruction({ mint: mint.address, authority: payer.address }),
    t22.getInitializeMint2Instruction({ mint: mint.address, decimals: 6, mintAuthority: payer.address, freezeAuthority: null }),
  ]);
  const [ata] = await t22.findAssociatedTokenPda({ owner: address(owner), mint: mint.address, tokenProgram: t22.TOKEN_2022_PROGRAM_ADDRESS });
  await send(payer, [
    spl.getCreateAssociatedTokenIdempotentInstruction({ payer, ata, owner: address(owner), mint: mint.address, tokenProgram: t22.TOKEN_2022_PROGRAM_ADDRESS }),
    t22.getMintToCheckedInstruction({ mint: mint.address, token: ata, mintAuthority: payer, amount: 5_000_000n, decimals: 6 }),
  ]);
  const pauseSig = await send(payer, [(t22 as any).getPauseInstruction({ mint: mint.address, authority: payer })]);
  await sleep(3000);
  const before = await scanTokenAccounts(owner, "devnet");
  const pausedFlag = before.find((a) => a.mint === mint.address)?.paused ?? false;

  const post = await fetch(`${site}/api/actions/bury?order=rent-desc&mint=`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ account: owner }) });
  const body = await post.json();
  if (body.type !== "transaction") throw new Error("Blink refused: " + JSON.stringify(body));
  const signed = await signTransaction([signer.keyPair], getTransactionDecoder().decode(Buffer.from(body.transaction, "base64")));
  const sent = await sendSigned("devnet", getBase64EncodedWireTransaction(signed));
  await sleep(3000);
  const after = await scanTokenAccounts(owner, "devnet");
  const siteTry = await (await fetch(`${site}/api/bury`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ owner, cluster: "devnet", accounts: [ata] }) })).json();
  const out = {
    label: "Poison pill: a paused Token-2022 account in the wallet does not block the Blink",
    at: new Date().toISOString(),
    wallet: owner,
    pausedMint: mint.address,
    pauseSignature: pauseSig,
    scanFlaggedPaused: pausedFlag,
    accountsBefore: before.length,
    blink: { status: post.status, message: body.message },
    burialSignature: sent.signature,
    burialOk: sent.ok,
    accountsAfter: after.length,
    remainingIsThePausedOne: after.length === 1 && after[0].mint === mint.address,
    siteBuildOfPausedAccountOnly: siteTry,
  };
  const fp = path.join(__dirname, "..", "docs", "actions-e2e-proof.json");
  const proof = JSON.parse(readFileSync(fp, "utf8"));
  proof.poisonPill = out;
  writeFileSync(fp, JSON.stringify(proof, null, 2));
  console.log(JSON.stringify(out, null, 1));
}
main().catch((e) => { console.error(e); process.exit(1); });
