# Validation of rules v1.1 against cited public cases

Scored 2026-12-04 under the pre-registration in `docs/PREREGISTRATION.md` (devnet memo in `data/public/v1/preregistration.json`). Misses first.

**Read this first.** The public set is tiny: 19 cited cases were found, 4 were scorable, 2 are held out. This is a spot check against public record, not a measurement of accuracy, and the intervals are very wide. No label here comes from a model or from Morgue's own classifier.

## Misses and non-hits on the held-out half (n = 2)

| Token | Public source says | Rules v1.1 says | Outcome |
|---|---|---|---|
| ONLYFANS (7oE8o8...) | P: Dev plus four wallets bought 79% of supply for about $6,000 in one Jito bundle, then those early wallets sold everything for about $121,000 after 1,138 other wallets bought in over 18 minutes. | U (undetermined); No cause reaches 0.40. | undetermined |
| LLAMA (8f5m7Y...) | D: Bitquery says the LaunchLab dev wallet bought 518,129,547 tokens (51.8% of supply) in the launch transaction and sold within 20 minutes, and a bundle group swept its SOL out about 7 October. | W2 (probable); Probable cause 0.80. | miss |

## Held-out result

- Hits (verdict equals the public cause, status probable): 0 of 2. Agreement 0% (0 to 66), n 2 (Wilson 95%).
- Soft hits (top cause matches but status is possible): 0.
- Undetermined verdicts: 1 of 2, 50% (9 to 91), n 2.
- Cohen's kappa (W1 and W2 merged): 0.00 (95% bootstrap 0.00 to 0.00).

Per cause (public code is the truth; recall = hit rate among cases the public source assigns to that cause):

| Cause | Public n | Predicted n | Recall (Wilson 95%) | Precision (Wilson 95%) |
|---|---|---|---|---|
| W2 Liquidity withdrawn (other wallet) | 0 | 1 | n/a | 0% (0 to 79), n 1 |
| P Pre-held supply dumped | 1 | 0 | 0% (0 to 79), n 1 | n/a |
| D Developer-address selling | 1 | 0 | 0% (0 to 79), n 1 | n/a |
| U Undetermined | 0 | 1 | n/a | 0% (0 to 79), n 1 |

Confusion matrix (rows public cause, columns rules v1.1): `{"P":{"U":1},"D":{"W2":1}}`

## Development half (n = 2), for transparency

| Token | Public source says | Rules v1.1 says | Outcome |
|---|---|---|---|
| PERCY (2pA25N...) | D: Bitquery says the LaunchLab dev wallet bought 51.8% of supply in the launch transaction and sold within 22 minutes, and the bundle group cashed out the same day as launch. | W2 (probable); Probable cause 0.76. | miss |
| Manlets (HM3Waj...) | W1: A wallet opened the PumpSwap pool with 64 SOL and a billion coins, traders bought for about 16 minutes, then the same wallet withdrew all SOL and coins and the coin never traded again. | F (probable); Probable cause 1.00. | miss |

## Cases that could not be scored

- GOLD: No pool on PumpSwap or Meteora DAMM v2 with a SOL, USDC or USDT quote (outside the cohort's venues)
- kylie: The public source states no mechanism that maps to one of our causes
- Kimchi: Not dead under the cohort's death test: Still trading or still holding liquidity
- CYBERLEEK: No pool on PumpSwap or Meteora DAMM v2 with a SOL, USDC or USDT quote (outside the cohort's venues)
- Kimchi: Not dead under the cohort's death test: Still trading or still holding liquidity
- kimchi: Not dead under the cohort's death test: Still trading or still holding liquidity
- LEVERAGE10: Not dead under the cohort's death test: Still trading or still holding liquidity
- FAT: No pool on PumpSwap or Meteora DAMM v2 with a SOL, USDC or USDT quote (outside the cohort's venues)
- XTO: The public source states no mechanism that maps to one of our causes
- XTO: The public source states no mechanism that maps to one of our causes
- HEV: Not dead under the cohort's death test: Still trading or still holding liquidity
- QUEEF: Not dead under the cohort's death test: Still trading or still holding liquidity
- BOP: Not dead under the cohort's death test: Still trading or still holding liquidity
- RAX: The public source states no mechanism that maps to one of our causes
- UFOBEAT: The public source states no mechanism that maps to one of our causes

## Changes after seeing misses

None. Rules v1.1 are unchanged since the pre-registration.

## Calibrated cause fractions

not computed: A misclassification-matrix correction needs tens of gold cases per cause. The cited public set has too few, so only raw cause fractions are published.

<!-- extras:start -->
## Gold set B (assembled Dec 4, after rules were frozen)

Frozen and hashed before scoring (`docs/setB-manifest.json`, commit f24fe09).

### Dead candidates from public sources

Only 2 tokens with a verifiable mint and a cited cause were found; 1 could be scored. The 40+ target was not reachable from public sources and the set was not padded with model labels.

- MIKA: public cause D (medium confidence). Rules v1.1 say S (probable): **miss**.
- WORLD: public cause W1 (low confidence). Not scored: No pool on PumpSwap or Meteora DAMM v2 with a SOL, USDC or USDT quote (outside the cohort's venues).

### Alive controls (false positives of the death test)

60 tokens that were clearly alive (reserve at least $50,000, 24h volume at least $5,000, pool at least 21 days old at the snapshot), chosen by seeded hash. The death test called 0 of them dead: false positive rate 0% (95% CI 0 to 6%, n=60). This tests the death test only, not the cause classification.

## Blind audit

Not yet complete.
<!-- extras:end -->
