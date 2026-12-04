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
import { getAddMemoInstruction } from "@solana-program/memo";
import { getTransferSolInstruction } from "@solana-program/system";
import { appendTransactionMessageInstructions, compileTransaction, createTransactionMessage, pipe, setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash } from "@solana/kit";
import { verifyAll } from "../src/core/burialDecode";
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

  // a Blink client fills the href template from the card's parameters (empty mint = all)
  const linkHref: string = cardBody.links.actions[0].href;
  const postUrl = linkHref.replace("{order}", "rent-desc").replace("{mint}", "");
  const post = await fetch(postUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ account: owner }) });
  const postBody = await post.json();
  if (!post.ok || postBody.type !== "transaction") throw new Error("action POST failed: " + JSON.stringify(postBody));
  const tx = getTransactionDecoder().decode(Buffer.from(postBody.transaction, "base64"));
  const signed = await signTransaction([signer.keyPair], tx);
  const sent = await sendSigned("devnet", getBase64EncodedWireTransaction(signed));
  if (!sent.ok) throw new Error("send failed: " + sent.err);
  await sleep(2500);
  const after = await scanTokenAccounts(owner, "devnet");
  const balAfter = Number((await rpc.getBalance(address(owner)).send()).value);

  // ---- second path: the site's own flow (POST /api/bury -> decode in the client -> sign -> PUT /api/bury with receipt) + relay abuse tests
  const seed2 = crypto.getRandomValues(new Uint8Array(32));
  const signer2 = await createKeyPairSignerFromPrivateKeyBytes(seed2);
  const owner2 = signer2.address as string;
  const demo2 = await (await fetch(`${site}/api/demo`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ owner: owner2 }) })).json();
  if (!demo2.ok) throw new Error("demo funding 2 failed: " + JSON.stringify(demo2));
  await sleep(2500);
  const live2 = await scanTokenAccounts(owner2, "devnet");
  const build = await (await fetch(`${site}/api/bury`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ owner: owner2, cluster: "devnet", accounts: live2.map((a) => a.pubkey) }) })).json();
  if (!build.transactions) throw new Error("bury build failed: " + JSON.stringify(build));
  const verified = verifyAll(build.transactions.map((t: string) => new Uint8Array(Buffer.from(t, "base64"))), owner2, live2.map((a) => a.pubkey));
  if (!verified.ok) throw new Error("client decode refused: " + verified.problems.join("; "));
  const putOf = async (b64: string, receipt: string | null) => {
    const r = await fetch(`${site}/api/bury`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ signed: b64, receipt }) });
    return { status: r.status, body: await r.json() };
  };
  // abuse 1: a SOL transfer plus a Morgue-looking memo, properly signed
  const bh = (await rpc.getLatestBlockhash().send()).value;
  const abuseMsg = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(signer2, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(bh, m),
    (m) => appendTransactionMessageInstructions([getTransferSolInstruction({ source: signer2, destination: address(owner), amount: 1n }), getAddMemoInstruction({ memo: "morgue bury v1 relay-test" })], m),
  );
  const abuseSigned = await signTransaction([signer2.keyPair], compileTransaction(abuseMsg));
  const abuse = await putOf(getBase64EncodedWireTransaction(abuseSigned), null);
  // abuse 2: the real burial signed but sent without its receipt
  const real = getTransactionDecoder().decode(Buffer.from(build.transactions[0], "base64"));
  const realSigned = getBase64EncodedWireTransaction(await signTransaction([signer2.keyPair], real));
  const noReceipt = await putOf(realSigned, null);
  const relayed = await putOf(realSigned, build.receipts?.[0] ?? null);
  await sleep(2500);
  const after2 = await scanTokenAccounts(owner2, "devnet");

  const proof = {
    label: "Solana Actions end to end, external signer, devnet",
    at: new Date().toISOString(),
    site,
    cluster: "devnet",
    chain: cardHeaders["x-blockchain-ids"],
    signer: owner,
    signerNote: "A fresh keypair made for this run. It is not a treasury, funder or personal key.",
    actionsJson,
    card: { endpoint: `${site}/api/actions/bury`, status: card.status, headers: cardHeaders, type: cardBody.type, title: cardBody.title, label: cardBody.label, actions: cardBody.links?.actions, parameters: cardBody.links?.actions?.[0]?.parameters },
    post: { url: postUrl, status: post.status, type: postBody.type, message: postBody.message },
    demoSetupSignature: demo.signature,
    accountsBefore: before.map((a) => ({ account: a.pubkey, program: a.program, lamports: a.lamports })),
    burialSignature: sent.signature,
    explorer: `https://explorer.solana.com/tx/${sent.signature}?cluster=devnet`,
    accountsAfter: after.length,
    balanceChangeLamports: balAfter - balBefore,
    siteFlow: {
      label: "Site flow: POST /api/bury, decoded in the client, signed, PUT /api/bury with the server receipt",
      signer: owner2,
      accountsBefore: live2.length,
      clientDecode: { ok: verified.ok, burns: verified.burns, closes: verified.closes, lines: verified.decoded.flatMap((d) => d.lines) },
      relayAbuseTransferPlusMemo: { status: abuse.status, response: abuse.body },
      relayWithoutReceipt: { status: noReceipt.status, response: noReceipt.body },
      relayed: { status: relayed.status, response: relayed.body },
      explorer: relayed.body?.signature ? `https://explorer.solana.com/tx/${relayed.body.signature}?cluster=devnet` : null,
      accountsAfter: after2.length,
    },
  };
  mkdirSync(path.join(__dirname, "..", "docs"), { recursive: true });
  writeFileSync(path.join(__dirname, "..", "docs", "actions-e2e-proof.json"), JSON.stringify(proof, null, 2));
  console.log(proof.burialSignature, "accounts before", before.length, "after", after.length, "balance change", proof.balanceChangeLamports);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
