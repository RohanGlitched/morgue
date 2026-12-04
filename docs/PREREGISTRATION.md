# Morgue validation: pre-registration (v1)

Frozen on 4 December 2026 (UTC). The SHA-256 of `docs/prereg-manifest.json` (which lists the SHA-256 of this file, the rules code and the gold files, computed with LF line endings) is written in a Solana devnet memo `morgue:prereg:v1:<sha256>` and in this repository's git history. Nothing below changes after that. A later change would be a new version published beside this one and would not apply to the scoring already done.

## 1. What is tested

Whether Morgue's rules v1.1 assign the cause that an independent public source states for a dead Solana token. The cause codes are W1, W2, P, D, E, S, F and U (`docs/RULES-V1.1.md`, `src/core/causes.ts`).

## 2. Ground truth

Ground truth is **only** a cause stated by a public source for a named token: a news article, an on-chain investigator's published investigation, a launchpad or exchange statement, a court or regulator filing. Every case in `gold/public-cases.json` carries the mint, the source's stated cause in one sentence, the source URL or URLs, a quote of at most 15 words, the URL where the full mint was seen, and the mapping to our codes with a note. **No label in the gold set comes from a model, from Morgue's classifier, or from the project's authors' own reading of on-chain data.** The mapping from a source's words to a code was written before any classifier output for any gold token was produced.

## 3. Eligibility (decided without the classifier)

A candidate case is scorable only if all of these hold, checked with Coingecko data (`gold/public-eligibility.json`):
1. The token's earliest pool on PumpSwap or Meteora DAMM v2 with a SOL, USDC or USDT quote was created between 16 May and 15 Nov 2026.
2. The token is dead under the cohort's token-level death test (reserve under $1,000 across all pools and under $1,000 traded in 14 days, or no real volume for 14 days with reserve under $5,000).
3. The public source states a mechanism that maps to one code. Sources that state only a price fall, a promotion, or a hijacked account are listed as candidates but not scored.

Cases that fail a test are listed with the reason. They are not dropped silently.

## 4. Split

Eligible cases are sorted by `sha256("morgue-gold-public-v1" + mint)` and alternated, starting with the development half (`gold/split-public.json`). The split exists before any classifier output for a gold token. Rules were not tuned on either half: v1.1 is frozen as is.

## 5. How a case is scored

The classifier is run once on each eligible token's evidence (same calls as the cohort), with rules v1.1 as hashed here. The verdict is:
- **hit:** the verdict code equals the public code and the status is probable;
- **soft hit:** the top-ranked cause equals the public code but the status is possible;
- **undetermined:** the verdict is U (counted as a miss for recall, and reported as its own rate);
- **miss:** any other code.
W1 and W2 are both reported separately and also merged as "W" (a public source that says "the pool opener withdrew" supports W1; W2 is never the public code).

## 6. What is published

On the held-out half, once: the list of misses first, then the confusion matrix, per-cause precision and recall with Wilson 95% intervals, the undetermined rate, Cohen's kappa with a bootstrap interval and the agreement rate. The development half is published beside it, labelled as such. Sample sizes are stated in plain words. With so few public cases the intervals are very wide, and the page says that the validation is a spot check of the classifier against public record, not a measurement of its accuracy. Any change made after seeing misses is listed below the table with a re-score and is never merged into the pre-registered result.

## 7. The secondary agreement check

The blind AI rater kit (`worker/ai-rater.ts`) is **not run**. Model labels are never ground truth and the public set is small enough that a model's agreement would add noise, not evidence.

## 8. Not tested here

Population-level fractions (cause shares by origin, speed, excess mortality) are descriptive outputs of the rules on the cohort. They are not validated by this test, and the report says so beside them.

## Deviation notes (appended Dec 5 2026; the text above is unchanged and still matches the devnet memo)

1. **Section 7 (AI rater).** The preregistration said the blind AI rater was not run. On Dec 4 a blind audit by three AI agents was run on 140 cases (120 dead, 20 alive controls) instead, with the sample frozen and hashed first (`docs/audit-manifest.json`, commit 8329d0e). That is a deviation from section 7. The auditors are AI agents, not humans, and their labels are not ground truth. Results are in `docs/VALIDATION.md`.
2. **Gold set B and the near-miss controls (set C)** were assembled after the rules were frozen and hashed only by git commit (`docs/setB-manifest.json`, `docs/setC-manifest.json`), not by an on-chain memo. Set B found 2 usable cited dead tokens, not 40.
3. **Rules v1.2** (`docs/RULES-V1.2.md`, "revised after external review, Dec 5") change the classifier after the cohort was read. v1.1 stays published as the preregistered result. v1.2 is exploratory and is not a test of anything preregistered. The preregistration covers the classifier text and gold files only: not the admission code, the report statistics or the weekly analyses (those were never preregistered).
4. **Weekly excess mortality.** The analysis fixed before the full cohort was read uses a 10% SOL weekly fall (one qualifying week). A 5% variant on the site was post hoc and is withdrawn.
5. **v1.1 was derived by reading the preliminary cohort** (disclosed in `docs/RULES-V1.1.md`), so cohort figures are not out of sample for v1.1.
