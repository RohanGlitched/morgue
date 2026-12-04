# Erratum to the pre-registration

`docs/PREREGISTRATION.md` says it was "Frozen on 4 December 2026 (UTC)". That date is wrong. The chain says:

| Record | Time (UTC) |
| --- | --- |
| Manifest `frozenAt` (`docs/prereg-manifest.json`) | 2026-12-03T20:26:29Z |
| Git commit `a31dfa7` | 2026-12-03T20:26:21Z |
| Devnet memo `morgue:prereg:v1:df13f1f2...dd40`, signature `65LZ1m3K...hMT9r` | block time 2026-12-03T20:26:30Z |

The freeze is **3 December 2026, 20:26 UTC**. The sentence in `PREREGISTRATION.md` stays as it was written, because that file is one of the files whose SHA-256 is anchored in the memo: editing it would break the hash the memo proves, and a quiet edit is exactly what a pre-registration exists to rule out. The date in this erratum, in `data/public/v1/preregistration.json` (`frozenAtUtc`) and in the memo's block time are the ones to trust.

`docs/RULES-V1.1.md` says "Frozen on 4 December 2026 (UTC), before any case in the held-out validation set was scored". That is a separate freeze of the rules, not the anchored one; its date is the one in its own header and in git history (`docs/setB-manifest.json` records Set B at 2026-12-04T01:23Z). Set B and the audit sample are hashed in git only; only the rules and gold-A manifest is anchored on chain.
