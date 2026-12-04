# Rules v1.2: revised after external review, Dec 4 2026

v1.1 remains published, unchanged, as the preregistered result: `data/public/v1/rules-v1.1/` (index, report, funnel, method, reconciliation) and `docs/RULES-V1.1.md`. v1.2 is a revision written after five external reviews and after the blind audit. It is not preregistered. It was not tuned to the audit labels (see the post-hoc comparison in `docs/VALIDATION.md`: agreement did not improve). The classifier, thresholds and cohort were changed only where a review found the text and the code disagreed, or a number was an artefact.

## What changed

| # | Change | Why |
|---|---|---|
| 1 | **W1 and W2 need four conditions.** The half-removed indicator (i1) is met; the largest removal is at or before the collapse (within 10 minutes after the start is allowed); the remover is a net withdrawer (it removed more USD than it added); the removal is at least $1,000 and at least 10% of peak liquidity. If any fails, W is struck and the next cause stands. | A review found a W1 case where the developer added 98.9 SOL and removed 5.0 SOL four minutes after the price had already fallen 98.6%. |
| 2 | **S needs the 20-sellers indicator (i9).** A fast fall where fewer than 20 wallets sold $500 or more is now undetermined (U): "a fast fall with no identified mechanism". | The method text said so; v1.1 did not enforce it. |
| 3 | **S and F are patterns, not causes.** Renamed "Fast fall, many sellers" and "Slow fall" ("no single shock" was dropped: it is false for about half of the slow falls). The headline of the report is the speed split. | S is the residual of fast deaths with many sellers; F is the absence of a fast fall. Both are set by a 24 h gate. |
| 4 | **Cohort hygiene.** Excluded: old tokens re-pooled inside the window (the holder history starts 30 or more days before the pool): 40 cases. Cases whose recorded peak is after the time of death: 6 cases (reviewers counted 9 under another definition). Both lists are in `data/public/v1/exclusions.json`. The cohort is 1,875 cases (was 1,921). | The window is for tokens launched in it. |
| 5 | **"Went to zero" is removed.** Dead means: reserve under $5,000 and no day above the volume floor in 14 days (or the stricter arm). Most dead tokens still hold $1,500 to $4,600 in the pool. | Accuracy. |
| 6 | **The rule score is not a probability.** The "probable" label and its figure are labelled an uncalibrated rule score. Rule-uncertainty intervals (prior and table perturbed) and a cluster bootstrap by week of death are published beside the case-level interval. | Hand-set table, correlated indicators. |
| 7 | **P: "acquired outside the pool".** Not implemented here. The chain agent's transfer-in output (`data/public/v1/supply/`) was not available to the rules in time; P keeps the v1.1 zero-buy definition and carries the bonding-curve caveat. | Honest scope. |

## Cause counts, v1.1 against v1.2 (as amended Dec 4) on the same cohort

Cohort: the 1,880 cases that remain after the exclusions and after six admitted tokens that have since recovered left the cohort (listed in `data/public/v1/revived.json`). v1.1 had 1,921 before exclusions. Source: `data/public/v1/rules-diff.json`. 152 cases change verdict between v1.1 and v1.2.

| Code | v1.1 | v1.2 |
|---|---|---|
| S (fast fall, many sellers) | 902 | 888 |
| F (slow fall) | 702 | 679 |
| P | 75 | 62 |
| E | 73 | 26 |
| D | 14 | 14 |
| W1 | 44 | 5 |
| W2 | 6 | 1 |
| U | 64 | 205 |

**Dec 4 amendment (second review).** The first v1.2 only required a cause's defining indicator to be computable, so 27 cases the W gate struck became "developer selling" with the developer indicator unmet. A cause now needs its defining evidence met: W (the four-part gate), P (i3), D (i4), E (i5), S (i9), F (slow fall with i7 and i3 known and unmet). Causes without it are struck before the posterior is computed, so the hard verdicts and the soft cause shares are one estimand (liquidity removed is 16 hard cases, 0.85%, and the soft share agrees). Cases where every cause is struck are undetermined (U). For the record, the first v1.2 (before the amendment) gave S 875, F 704, P 75, E 74, D 41, W1 16, W2 0, U 90 on 1,875 cases. Exploratory, post hoc.

## What is not changed

The hand-set priors and indicator table, the 24 h fast and slow cut, the notability screen ($25,000 from non-round-trip wallets among the 50 most profitable), round-trip thresholds, and the death test. Their sensitivity is reported, not tuned.

## Sensitivity and strata (all in `report.json` under `v12`)

- Speed split at 12, 24, 36 and 48 hours.
- Cause shares among fast deaths only.
- Cause shares by birth month (June births are 73% faded, October births 24%: right-censoring and a thin early frame, not a trend in how tokens die) and for tokens at least 28 days old at the snapshot.
- Hour-of-day chi-square (the death hour is not uniform).
- Rule-uncertainty and week-cluster intervals.

## What "died" means: collapsed, not stopped (added Dec 4, after the near-miss test)

The cohort's "dead" is a collapse, not a cessation. Exact sentence for the site: **Collapsed: the pool holds under $5,000 and the token has traded under 0.5% of its own peak day (at least $100) for 14 days. A collapsed token can still trade small amounts.** The near-miss test (gold set C) found 36 of 60 tokens with $1,000 to $5,000 in the pool that still trade above $500 a day called collapsed, because the volume floor is relative to each token's own peak.

## R3 amendments (Dec 4, third external review)

1. **The share of the pool a removal took is measured at the removal, not against today's pool.** Earlier versions divided the removed amount by the removed amount plus today's (empty) pool, so almost every pull looked like 90% or more. `worker/removal-reserve.ts` now reads the removal transactions on a public Solana RPC and takes the pool's quote-vault balance before and after (checked on GUZZLEGOAT: the pool held 413.07 SOL, 36.2% was removed, not 96%). All 234 cases with a recorded removal were read. Median share taken by the largest removal group: 0.8% (quartiles 0.06% and 23%). 23 of 234 (9.8%) took half or more.
2. **The W gate no longer fails on a missing collapse time.** When no 90% fall was found, the removal itself is the event: it passes on size (half or more of the pool just before, at least $1,000 and 10% of peak liquidity) if the remover is a net withdrawer. TOPBLAST (the developer removed 100% of the pool in one transaction) is now W1.
3. **New indicator i13, "pulled part of the pool and sold the withdrawn tokens".** The removing wallet sold $500 or more into the pool within 60 seconds of the removal. It is read from the trades window around the collapse, so it is known for 79 of 234 removal cases and met in 32. It feeds the rule score but is not a defining indicator. A pull that took under half of the pool and was sold within 60 seconds stays undetermined (GUZZLEGOAT) and says so in its reason text.
4. **Result.** Liquidity removed: 6 of 1880 cases labelled (0.32%, 95% 0.15 to 0.69%). Any recorded removal: 234 (12.4%). Pools emptied by withdrawals (the pool is empty today and a removal was the largest event): 43, labelled W1 4, U 39. These are three different measures; `report.json` `removalSummary` publishes all three side by side. Most pulls take a small part of the pool, so "liquidity pulled" is rare as a cause and common as an event.
5. **The October cluster.** The first v1.2 had all 16 W1 verdicts born 13 to 29 October. Under the corrected measure there are 6 W labels and the half-or-more removals (read from chain) fall in August, September, October and November, not only October (see `removalSummary.byBirthMonth`). Liquidity-removal events exist in every birth month, so this is not a gap in the removal feed. The "pool emptied by withdrawals" mechanism label is concentrated in October and November, and the pool listing the cohort was built from thins sharply with pool age (pools listed for one creation day, no holder filter: 10 on PumpSwap for 15 June against 74 for 10 November; `data/public/v1/frame-depth.json`), so month-to-month differences mix changes in behaviour with how many older dead pools the listing returns. We do not claim the October concentration is a new tactic.
6. **Rule sensitivity is the real classifier.** The rule-uncertainty simulation now re-runs `decideV12` (the same function the classifier uses) from each case's published indicators with a perturbed table; each interval contains the unperturbed point estimate, which is the hard verdict share.
7. **Patterns renamed.** S is "Fast fall, many sellers" and F is "Slow fall". "No single shock" was dropped: it is false for about half of the slow falls.

### Strict sensitivity (`report.json` under `v12.strictDeath`)

Strict death: reserve under $1,000 and no UTC day with $100 or more of volume in the last 7 days. The $1,000 and $100 figures are the main test's own strict-arm reserve and volume floor; 7 days is half of its 14, enough to call a quiet week stopped without waiting a fortnight.

| | Main (collapsed) | Strict subset |
|---|---|---|
| Cases | 1,880 | 106 (5.7%, CI 4.7 to 6.8) |
| Fast (90% fall within 24 h) | 62.4% | 87.7% (80.1 to 92.7), n=106 |
| Fast at 12 / 36 / 48 h | 49.0 / 72.0 / 75.1% | 84.9 / 89.6 / 90.6% |
| Among fast: many-sellers pattern | 76% | 33% |
| Among fast: P | 5% | 27% |
| Among fast: E | 2% | 6% |
| Among fast: D | 1% | 3% |
| Among fast: undetermined | 15% | 28% |
| Among fast: W1 | 0% | 2% |

Reading: almost all of the cohort is collapsed rather than stopped; only about 6% has stopped trading by the strict test. Tokens that have stopped are overwhelmingly fast deaths and are far more often pre-held supply (P) or early-buyer (E) cases than stampedes. The slow "faded" pattern is nearly absent among strictly stopped tokens (13 of 106). The strict subset is small, so the cause shares there are wide. Near-miss controls re-tested under the strict definition: 0 of 36 still flagged (this is nearly true by construction, since those controls hold at least $1,000; see `docs/VALIDATION.md`).

### Enumeration completeness (SPEC section 12, item 2): not done

The test needs an independent count of the day's pump.fun graduations. The only independent enumerations (`/onchain/categories/pump-fun/pools`, `/dexes/pumpswap/pools`) cannot be addressed by creation day for the cohort window (page 200 reaches only about four hours back; the other is sorted by current activity), so it cannot be run within the call budget. The monthly cohort sizes rise from 77 (May) to 452 (October), and the report does not claim the early months are complete.
