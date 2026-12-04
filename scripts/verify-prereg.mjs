// Verify the pre-registration: hash each anchored file as it is now (line endings normalised) and compare with the
// hashes recorded in data/public/v1/preregistration.json. Usage: node scripts/verify-prereg.mjs [--write]
// --write also stores the comparison in data/public/v1/prereg-head.json for the /method page.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pre = JSON.parse(readFileSync(path.join(ROOT, "data/public/v1/preregistration.json"), "utf8"));
const sha = (t) => createHash("sha256").update(t.replace(/\r\n/g, "\n")).digest("hex");
const WHY = {
  "src/core/causes.ts": "Rules v1.2 renamed the stampede and faded causes as patterns and removed the 'went to zero' wording (docs/RULES-V1.2.md).",
  "src/core/rules/features.ts": "Rules v1.2 added the W1/W2 removal conditions, the repooled and peak-after-death exclusions and the collapsed-pool and strict-death definitions.",
  "src/core/rules/classify.ts": "Rules v1.2 added the S gate (20 sellers), the four-part W gate and rule-score wording; the Dec 4 amendment requires a cause's defining indicator to be met.",
};
const COPY = { "src/core/causes.ts": "docs/prereg-v1.1/causes.ts.txt", "src/core/rules/features.ts": "docs/prereg-v1.1/features.ts.txt", "src/core/rules/classify.ts": "docs/prereg-v1.1/classify.ts.txt" };
const rows = pre.files.map((f) => {
  const now = sha(readFileSync(path.join(ROOT, f.path), "utf8"));
  const same = now === f.sha256;
  const copy = COPY[f.path] ?? null;
  const copyOk = copy ? sha(readFileSync(path.join(ROOT, copy), "utf8")) === f.sha256 : null;
  return { path: f.path, anchored: f.sha256, head: now, same, why: same ? "" : WHY[f.path] ?? "Changed after the anchor; see git history.", frozenCopy: copy, frozenCopyMatchesAnchor: copyOk, verifyAt: same ? "HEAD" : `git show v1.1-prereg:${f.path}${copy ? " or " + copy : ""}` };
});
// the memo itself: rebuild the manifest from the files at the freeze commit (tag v1.1-prereg = a31dfa7) and compare with the memo on devnet
let chain = "not-checked";
if (process.argv.includes("--chain")) {
  const { execFileSync } = await import("node:child_process");
  const man = JSON.parse(readFileSync(path.join(ROOT, "docs/prereg-manifest.json"), "utf8"));
  const files = pre.files.map((f) => ({ path: f.path, sha256: sha(execFileSync("git", ["show", `v1.1-prereg:${f.path}`], { cwd: ROOT, maxBuffer: 1 << 26 }).toString("utf8")) }));
  const rebuilt = sha(JSON.stringify({ version: 1, rules: "1.1", frozenAt: man.frozenAt, files }, null, 1) + String.fromCharCode(10));
  const memo = `morgue:prereg:v1:${rebuilt}`;
  chain = memo === pre.memo ? "manifest rebuilt from the freeze commit matches the memo" : "MISMATCH";
  try {
    const r = await fetch("https://api.devnet.solana.com", { method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(20000), body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTransaction", params: [pre.signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "confirmed" }] }) });
    const j = await r.json();
    const m = (j?.result?.transaction?.message?.instructions ?? []).find((i) => i.program === "spl-memo");
    chain += m ? (m.parsed === memo ? "; devnet memo read back: match" : "; devnet memo read back: MISMATCH") : "; devnet transaction not readable";
  } catch { chain += "; devnet unreachable"; }
  console.log(chain);
}
for (const r of rows) console.log(r.same ? "match   " : "DIFFERS ", r.path);
if (process.argv.includes("--write")) writeFileSync(path.join(ROOT, "data/public/v1/prereg-head.json"), JSON.stringify({ memo: pre.memo, freezeCommit: "a31dfa7", freezeTag: "v1.1-prereg", chain, rows }, null, 1) + "\n");
