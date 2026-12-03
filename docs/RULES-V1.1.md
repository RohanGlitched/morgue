# Rules v1.1: what changed from v1.0

Frozen on 4 December 2026 (UTC), before any case in the held-out validation set was scored. v1.0 is tagged `rules-v1.0` in git (commit `965730e`). Everything not listed here is unchanged: cohort definition, death test, collapse definition, cause codes W1 W2 P D E S F U, the indicator table and its probabilities, the 0.6 and 0.4 verdict thresholds.

Effects below are measured on the preliminary cohort (one creation day in seven, 354 admitted under v1.0), by re-running admission and classification from cached evidence. No new Coingecko call was needed for any of the five changes. Full-cohort effects are in `data/public/v1/rules-diff.json` after the full run.

## Changes

| # | Change | Why | Effect on the preliminary cohort |
|---|---|---|---|
| 1 | **Round-trip wallets are removed from money in, money out, profit shares and the notability test.** A round-trip wallet has 20 or more buys and 20 or more sells with buy and sell totals within 3% of each other (`isRoundTrip` in `src/core/rules/features.ts`). They are still shown in the case file's wallet table, flagged, and counted in `roundTripWallets` and `roundTripIn`. | In v1.0 they supplied 54.3% of the money in. They are volume, not investment, and they let wash-traded manual PumpSwap copycats clear the $25,000 notability bar. | 37 of 354 cases no longer pass notability (W1 15, E 14, F 7, S 1). |
| 2 | **Gates between mechanism and cause.** P, E and S can only be called when the fall was sudden or rapid (90% within a day). F can only be called when the decline was slow. W1, W2 and D are not gated. | SPEC section 3.2 always required this, but v1.0 wrote it only into the indicator table, so a slow fade with early wallets in profit scored E on early share alone. 24 of the 27 E verdicts in v1.0 were slow deaths. | 10 E verdicts became F. Final E count on the same cohort: 12 (was 27). |
| 3 | **Peak must sit on a real-volume day.** On daily candles the peak close is taken only among closed days whose volume reaches the death test's volume threshold (the larger of $100 and 0.5% of the peak day's volume). Falls back to all closed days if none qualify. | A single dust trade can print a 1,000x close in a thin pool, which made the "peak" a ghost and the 90% fall unreachable or fake. | Part of the changes in the row below. |
| 4 | **The snapshot's own UTC day is not a closed candle.** Its close is ignored for peak and collapse tests (its volume still counts). | A partial day's close is not a close. | Part of the changes in the row below. |
| 5 | **One day between peak close and collapse close is rapid, not slow.** v1.0 forced any collapse seen only on daily candles to more than 24 hours. Now a gap of one day or less keeps its measured gap. Gaps over one day are still slow. | A fall from one daily close to the next is within 24 hours by definition. | 7 deaths moved from slow to rapid. Verdict changes in rows 3 to 5 together: F to U 8, U to E 7, S to E 2, F to S 1, U to P 1. |
| 6 | **Early-buy reference price** is the refined peak close (minute window when available) instead of the highest daily close. | Consistency with the collapse test; the daily peak could be a different spike from the one that collapsed. | Included in the verdict changes above. |

## E-cause review on slow deaths

All 24 slow-death E verdicts in v1.0 had an early-wallet profit share of 99 to 100% and a death age under 32 hours. The share is near 100% by construction on very young pools: with a short life, most wallets that ended in profit bought below a tenth of the peak close. That is a description of a young pool, not evidence of early wallets selling. With the gate in change 2 they are decided by the other indicators (mostly F). The 3 rapid E verdicts of v1.0 stay E.

## Counts, same evidence, v1.0 against v1.1

| | v1.0 | v1.1 |
|---|---|---|
| Admitted deaths | 354 | 317 |
| F | 144 | 138 |
| S | 117 | 115 |
| W1 | 44 | 29 |
| E | 27 | 12 |
| P | 4 | 5 |
| D | 2 | 2 |
| W2 | 1 | 1 |
| U | 15 | 15 |

## Honest notes

- These changes were chosen from reading the preliminary cohort's output (the same data they were measured on), so the table above describes what changed, not an out-of-sample improvement. The held-out validation set (public cases, `gold/`) was not looked at while choosing them.
- The conditional-probability table is unchanged and still hand-set from the Dec 2 spikes.
