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
  "docs/PREREGISTRATION.md": "The v1.2 commit added a pointer to the v1.2 rules after the anchor; the frozen v1.1 text is in git at a31dfa7.",
  "src/core/causes.ts": "v1.2 renamed the stampede and faded causes as patterns and removed the 'went to zero' wording.",
  "src/core/rules/features.ts": "v1.2 added the W1/W2 removal conditions and the collapsed-pool definition.",
  "src/core/rules/classify.ts": "v1.2 added the i9 gate for stampede, the W1/W2 four-condition gate and the rule-score wording.",
};
const rows = pre.files.map((f) => {
  const now = sha(readFileSync(path.join(ROOT, f.path), "utf8"));
  const same = now === f.sha256;
  return { path: f.path, anchored: f.sha256, head: now, same, why: same ? "" : WHY[f.path] ?? "Changed after the anchor; see git history." };
});
for (const r of rows) console.log(r.same ? "match   " : "DIFFERS ", r.path);
if (process.argv.includes("--write")) writeFileSync(path.join(ROOT, "data/public/v1/prereg-head.json"), JSON.stringify({ memo: pre.memo, rows }, null, 1) + "\n");
