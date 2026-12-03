/**
 * Pre-registration: hash the frozen files, write docs/prereg-manifest.json, and (with --send) write
 * morgue:prereg:v1:<sha256 of the manifest> to Solana DEVNET as an SPL Memo, signed by the Morgue devnet tester key
 * under %USERPROFILE%\.long-tail\morgue\. Writes data/public/v1/preregistration.json (public signature only).
 * Usage: tsx scripts/prereg.ts [--send]
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { appendTransactionMessageInstructions, createKeyPairSignerFromBytes, createTransactionMessage, getBase64EncodedWireTransaction, pipe, setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash, signTransactionMessageWithSigners } from "@solana/kit";
import { getAddMemoInstruction } from "@solana-program/memo";
import { rpcFor, sendSigned } from "../src/core/solana";

const ROOT = path.resolve(__dirname, "..");
const FILES = [
  "docs/PREREGISTRATION.md",
  "docs/RULES-V1.1.md",
  "src/core/causes.ts",
  "src/core/rules/features.ts",
  "src/core/rules/classify.ts",
  "gold/public-cases.json",
  "gold/public-eligibility.json",
  "gold/split-public.json",
];
const lf = (b: Buffer) => Buffer.from(b.toString("utf8").replace(/\r\n/g, "\n"));
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");

async function main() {
  const files = FILES.map((f) => ({ path: f, sha256: sha(lf(readFileSync(path.join(ROOT, f)))) }));
  const manifest = { version: 1, rules: "1.1", frozenAt: new Date().toISOString(), files };
  const text = JSON.stringify(manifest, null, 1) + "\n";
  writeFileSync(path.join(ROOT, "docs", "prereg-manifest.json"), text);
  const hash = sha(lf(Buffer.from(text)));
  console.log("manifest sha256", hash);
  const out: any = { memo: `morgue:prereg:v1:${hash}`, manifestSha256: hash, files };
  if (process.argv.includes("--send")) {
    const fp = path.join(os.homedir(), ".long-tail", "morgue", "devnet-tester.json");
    if (!existsSync(fp)) throw new Error("tester key missing");
    const signer = await createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(fp, "utf8"))));
    const rpc = rpcFor("devnet");
    const { value: bh } = await rpc.getLatestBlockhash().send();
    const msg = pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayerSigner(signer, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(bh, m),
      (m) => appendTransactionMessageInstructions([getAddMemoInstruction({ memo: out.memo })], m),
    );
    const signed = await signTransactionMessageWithSigners(msg);
    const r = await sendSigned("devnet", getBase64EncodedWireTransaction(signed));
    console.log(r);
    if (!r.ok) throw new Error("memo failed");
    out.cluster = "devnet";
    out.signer = signer.address;
    out.signature = r.signature;
    out.explorer = `https://explorer.solana.com/tx/${r.signature}?cluster=devnet`;
    out.sentAt = new Date().toISOString();
  }
  writeFileSync(path.join(ROOT, "data", "public", "v1", "preregistration.json"), JSON.stringify(out, null, 1) + "\n");
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
