/**
 * Solana Actions end to end against a deployed Morgue site, DEVNET ONLY, with an external signer.
 *  1. makes a fresh throwaway keypair (never a treasury, funder or personal key)
 *  2. asks the site's demo endpoint to fund it with three devnet test token accounts
 *  3. GET /api/actions/bury (Action card), POST {account} (unsigned transaction)
 *  4. signs locally, sends to devnet, confirms, checks the accounts are closed
 * Writes docs/actions-e2e-proof.json. Usage: npx tsx scripts/actions-e2e.ts https://morgue-pi.vercel.app
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { address, createKeyPairSignerFromPrivateKeyBytes, getBase64EncodedWireTransaction, getTransactionDecoder, signTransaction } from "@solana/kit";
import { rpcFor, scanTokenAccounts, sendSigned } from "../src/core/solana";

const site = (process.argv[2] || "https://morgue-pi.vercel.app").replace(/\/$/, "");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const seed = crypto.getRandomValues(new Uint8Array(32));
  const signer = await createKeyPairSignerFromPrivateKeyBytes(seed);
  const owner = signer.address as string;
  console.log("signer", owner);
  const demo = await (await fetch(`${site}/api/demo`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ owner }) })).json();
  if (!demo.ok) throw new Error("demo funding failed: " + JSON.stringify(demo));
  await sleep(2500);
  const before = await scanTokenAccounts(owner, "devnet");
  const rpc = rpcFor("devnet");
  const balBefore = Number((await rpc.getBalance(address(owner)).send()).value);

  const card = await fetch(`${site}/api/actions/bury`);
  const cardBody = await card.json();
  const cardHeaders = { "x-action-version": card.headers.get("x-action-version"), "x-blockchain-ids": card.headers.get("x-blockchain-ids"), cors: card.headers.get("access-control-allow-origin") };
  const actionsJson = await (await fetch(`${site}/actions.json`)).json();

  const post = await fetch(`${site}/api/actions/bury`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ account: owner }) });
  const postBody = await post.json();
  if (!post.ok || postBody.type !== "transaction") throw new Error("action POST failed: " + JSON.stringify(postBody));
  const tx = getTransactionDecoder().decode(Buffer.from(postBody.transaction, "base64"));
  const signed = await signTransaction([signer.keyPair], tx);
  const sent = await sendSigned("devnet", getBase64EncodedWireTransaction(signed));
  if (!sent.ok) throw new Error("send failed: " + sent.err);
  await sleep(2500);
  const after = await scanTokenAccounts(owner, "devnet");
  const balAfter = Number((await rpc.getBalance(address(owner)).send()).value);

  const proof = {
    label: "Solana Actions end to end, external signer, devnet",
    at: new Date().toISOString(),
    site,
    cluster: "devnet",
    chain: cardHeaders["x-blockchain-ids"],
    signer: owner,
    signerNote: "A fresh keypair made for this run. It is not a treasury, funder or personal key.",
    actionsJson,
    card: { endpoint: `${site}/api/actions/bury`, status: card.status, headers: cardHeaders, type: cardBody.type, title: cardBody.title, label: cardBody.label, actions: cardBody.links?.actions },
    post: { status: post.status, type: postBody.type, message: postBody.message },
    demoSetupSignature: demo.signature,
    accountsBefore: before.map((a) => ({ account: a.pubkey, program: a.program, lamports: a.lamports })),
    burialSignature: sent.signature,
    explorer: `https://explorer.solana.com/tx/${sent.signature}?cluster=devnet`,
    accountsAfter: after.length,
    balanceChangeLamports: balAfter - balBefore,
  };
  mkdirSync(path.join(__dirname, "..", "docs"), { recursive: true });
  writeFileSync(path.join(__dirname, "..", "docs", "actions-e2e-proof.json"), JSON.stringify(proof, null, 2));
  console.log(proof.burialSignature, "accounts before", before.length, "after", after.length, "balance change", proof.balanceChangeLamports);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
