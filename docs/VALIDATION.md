# Validation of rules v1.2 against cited public cases

Scored 2026-12-04 under the pre-registration in `docs/PREREGISTRATION.md` (devnet memo in `data/public/v1/preregistration.json`). Misses first.

**Read this first.** The public set is tiny: 19 cited cases were found, 4 were scorable, 2 are held out. This is a spot check against public record, not a measurement of accuracy, and the intervals are very wide. No label here comes from a model or from Morgue's own classifier.

## Misses and non-hits on the held-out half (n = 2)

| Token | Public source says | Rules v1.1 says | Outcome |
|---|---|---|---|
| ONLYFANS (7oE8o8...) | P: Dev plus four wallets bought 79% of supply for about $6,000 in one Jito bundle, then those early wallets sold everything for about $121,000 after 1,138 other wallets bought in over 18 minutes. | U (undetermined); No cause reaches 0.40. | undetermined |
| LLAMA (8f5m7Y...) | D: Bitquery says the LaunchLab dev wallet bought 518,129,547 tokens (51.8% of supply) in the launch transaction and sold within 20 minutes, and a bundle group swept its SOL out about 7 October. | W2 (probable); Rule score 0.80 (hand-set rules, not a calibrated probability). | miss |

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
| PERCY (2pA25N...) | D: Bitquery says the LaunchLab dev wallet bought 51.8% of supply in the launch transaction and sold within 22 minutes, and the bundle group cashed out the same day as launch. | W2 (probable); Rule score 0.76 (hand-set rules, not a calibrated probability). | miss |
| Manlets (HM3Waj...) | W1: A wallet opened the PumpSwap pool with 64 SOL and a billion coins, traders bought for about 16 minutes, then the same wallet withdrew all SOL and coins and the coin never traded again. | F (probable); Rule score 1.00 (hand-set rules, not a calibrated probability). | miss |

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

## Near-miss controls (set C, assembled Dec 4 after external review)

The alive controls of set B sit far from the death screen (reserve at least $50,000 against a screen of under $5,000), so they cannot fail. Set C is the test that can: 60 tokens in the cohort roster with a reserve of $1,000 to under $5,000 that still trade (24h volume of at least $500), frozen and hashed before the death test was run (docs/setC-manifest.json, commit a8d33f2).

**The death test called 36 of 60 dead (60% (95% CI 47 to 71%, n=60)).** Reading: the test's "real volume" floor is $100 or 0.5% of the token's own peak day, whichever is larger, so a token trading above $500 a day but below 0.5% of a large peak counts as dead. The median 24h volume of the 36 flagged tokens is about $1,150. Whether these are dead or merely dying is a matter of definition: the cohort's "dead" means "reserve under $5,000 and no day above the volume floor in 14 days", not "empty" and not "no trades". This is the most important caveat on the death test.

Under the strict definition (reserve under $1,000 and no day with $100 or more of volume in the last 7 days) 0 of the 36 flagged controls are still flagged (0 of 60 overall). This is close to true by construction, because these controls hold at least $1,000 in the pool; the volume arm alone is met by 6 of the 36. So the strict definition does not flag tokens that are merely quiet, and the collapse definition is the one that is relative to each token's own peak.

## Rules v1.2 on the same public cases (post hoc)

v1.2 was written after these cases were scored, so this is not a test of v1.2.

- null (set A, dev): public W1; v1.1 F; v1.2 F (probable): miss.
- null (set A, held-out): public P; v1.1 U; v1.2 U (undetermined): miss.
- LLAMA (set A, held-out): public D; v1.1 W2; v1.2 D (probable): hit.
- PERCY (set A, dev): public D; v1.1 W2; v1.2 S (probable): miss.
- MIKA (set B, n/a): public D; v1.1 S; v1.2 S (probable): miss.

1 of 5 hits under v1.2.

## Near-miss controls (set C, assembled Dec 4 after external review)

The alive controls of set B sit far from the death screen (reserve at least $50,000 against a screen of under $5,000), so they cannot fail. Set C is the test that can: 60 tokens in the cohort roster with a reserve of $1,000 to under $5,000 that still trade (24h volume of at least $500), frozen and hashed before the death test was run (docs/setC-manifest.json, commit a8d33f2).

**The death test called 36 of 60 dead (60% (95% CI 47 to 71%, n=60)).** Reading: the test's "real volume" floor is $100 or 0.5% of the token's own peak day, whichever is larger, so a token trading above $500 a day but below 0.5% of a large peak counts as dead. The median 24h volume of the 36 flagged tokens is about $1,150. Whether these are dead or merely dying is a matter of definition: the cohort's "dead" means "reserve under $5,000 and no day above the volume floor in 14 days", not "empty" and not "no trades". This is the most important caveat on the death test.

Under the strict definition (reserve under $1,000 and no day with $100 or more of volume in the last 7 days) 0 of the 36 flagged controls are still flagged (0 of 60 overall). This is close to true by construction, because these controls hold at least $1,000 in the pool; the volume arm alone is met by 6 of the 36. So the strict definition does not flag tokens that are merely quiet, and the collapse definition is the one that is relative to each token's own peak.

## Rules v1.2 on the same public cases (post hoc)

v1.2 was written after these cases were scored, so this is not a test of v1.2.

- null (set A, dev): public W1; v1.1 F; v1.2 F (probable): miss.
- null (set A, held-out): public P; v1.1 U; v1.2 U (undetermined): miss.
- LLAMA (set A, held-out): public D; v1.1 W2; v1.2 U (undetermined): miss.
- PERCY (set A, dev): public D; v1.1 W2; v1.2 S (probable): miss.
- MIKA (set B, n/a): public D; v1.1 S; v1.2 S (probable): miss.

0 of 5 hits under v1.2.

## Near-miss controls (set C, assembled Dec 4 after external review)

The alive controls of set B sit far from the death screen (reserve at least $50,000 against a screen of under $5,000), so they cannot fail. Set C is the test that can: 60 tokens in the cohort roster with a reserve of $1,000 to under $5,000 that still trade (24h volume of at least $500), frozen and hashed before the death test was run (docs/setC-manifest.json, commit a8d33f2).

**The death test called 36 of 60 dead (60% (95% CI 47 to 71%, n=60)).** Reading: the test's "real volume" floor is $100 or 0.5% of the token's own peak day, whichever is larger, so a token trading above $500 a day but below 0.5% of a large peak counts as dead. The median 24h volume of the 36 flagged tokens is about $1,150. Whether these are dead or merely dying is a matter of definition: the cohort's "dead" means "reserve under $5,000 and no day above the volume floor in 14 days", not "empty" and not "no trades". This is the most important caveat on the death test.

Under the strict definition (reserve under $1,000 and no day with $100 or more of volume in the last 7 days) 0 of the 36 flagged controls are still flagged (0 of 60 overall). This is close to true by construction, because these controls hold at least $1,000 in the pool; the volume arm alone is met by 6 of the 36. So the strict definition does not flag tokens that are merely quiet, and the collapse definition is the one that is relative to each token's own peak.

## Rules v1.2 on the same public cases (post hoc)

v1.2 was written after these cases were scored, so this is not a test of v1.2.

- null (set A, dev): public W1; v1.1 F; v1.2 F (probable): miss.
- null (set A, held-out): public P; v1.1 U; v1.2 U (undetermined): miss.
- LLAMA (set A, held-out): public D; v1.1 W2; v1.2 U (undetermined): miss.
- PERCY (set A, dev): public D; v1.1 W2; v1.2 S (probable): miss.
- MIKA (set B, n/a): public D; v1.1 S; v1.2 S (probable): miss.

0 of 5 hits under v1.2.

## Near-miss controls (set C, assembled Dec 4 after external review)

The alive controls of set B sit far from the death screen (reserve at least $50,000 against a screen of under $5,000), so they cannot fail. Set C is the test that can: 60 tokens in the cohort roster with a reserve of $1,000 to under $5,000 that still trade (24h volume of at least $500), frozen and hashed before the death test was run (docs/setC-manifest.json, commit a8d33f2).

**The death test called 36 of 60 dead (60% (95% CI 47 to 71%, n=60)).** Reading: the test's "real volume" floor is $100 or 0.5% of the token's own peak day, whichever is larger, so a token trading above $500 a day but below 0.5% of a large peak counts as dead. The median 24h volume of the 36 flagged tokens is about $1,150. Whether these are dead or merely dying is a matter of definition: the cohort's "dead" means "reserve under $5,000 and no day above the volume floor in 14 days", not "empty" and not "no trades". This is the most important caveat on the death test.

Under the strict definition (reserve under $1,000 and no day with $100 or more of volume in the last 7 days) 0 of the 36 flagged controls are still flagged (0 of 60 overall). This is close to true by construction, because these controls hold at least $1,000 in the pool; the volume arm alone is met by 6 of the 36. So the strict definition does not flag tokens that are merely quiet, and the collapse definition is the one that is relative to each token's own peak.

## Rules v1.2 on the same public cases (post hoc)

v1.2 was written after these cases were scored, so this is not a test of v1.2.

- null (set A, dev): public W1; v1.1 F; v1.2 F (probable): miss.
- null (set A, held-out): public P; v1.1 U; v1.2 U (undetermined): miss.
- LLAMA (set A, held-out): public D; v1.1 W2; v1.2 U (undetermined): miss.
- PERCY (set A, dev): public D; v1.1 W2; v1.2 S (probable): miss.
- MIKA (set B, n/a): public D; v1.1 S; v1.2 S (probable): miss.

0 of 5 hits under v1.2.

<!-- extras:start -->
## Gold set B (assembled Dec 4, after rules were frozen)

Frozen and hashed before scoring (`docs/setB-manifest.json`, commit f24fe09).

### Dead candidates from public sources

Only 2 tokens with a verifiable mint and a cited cause were found; 1 could be scored. The 40+ target was not reachable from public sources and the set was not padded with model labels.

- MIKA: public cause D (medium confidence). Rules v1.1 say S (probable): **miss**.
- WORLD: public cause W1 (low confidence). Not scored: No pool on PumpSwap or Meteora DAMM v2 with a SOL, USDC or USDT quote (outside the cohort's venues).

### Alive controls (false positives of the death test)

60 tokens that were clearly alive (reserve at least $50,000, 24h volume at least $5,000, pool at least 21 days old at the snapshot), chosen by seeded hash. The death test called 0 of them dead: false positive rate 0% (95% CI 0 to 6%, n=60). This tests the death test only, not the cause classification.

## Blind audit by three AI agents

**The auditors are AI agents reading raw evidence bundles, not humans.** Each of 140 cases (120 dead, 20 alive controls) was audited independently by three agents that saw the raw facts and the rule text and no classifier label. The sample was frozen and hashed first (`docs/audit-manifest.json`, commit 8329d0e) and is stratified by the classifier's cause, so overall agreement is not a cohort-wide accuracy.


### Disagreements first (39)

- 2Er3UtbQ...: classifier W2, auditors U/U/U, majority U
- 38Yai6pC...: classifier W1, auditors S/S/S, majority S
- 3BAXtVzS...: classifier E, auditors U/U/U, majority U
- 3wrwK9Cc...: classifier U, auditors E/E/E, majority E
- 4C8xh6tW...: classifier W1, auditors S/W1/S, majority S
- 4EKDKWJD...: classifier W1, auditors U/F/W1, majority NO_MAJORITY
- 4z74i8Jo...: classifier P, auditors S/U/U, majority U
- 5EAUpz8F...: classifier U, auditors S/S/U, majority S
- 5uyemNHM...: classifier P, auditors U/P/S, majority NO_MAJORITY
- 7gmxQoGq...: classifier E, auditors U/E/U, majority U
- 8VxPcu3K...: classifier E, auditors S/U/U, majority U
- 97jCC4dL...: classifier U, auditors E/E/E, majority E
- 9xJtKxAc...: classifier W2, auditors S/S/P, majority S
- AoRPrSYK...: classifier E, auditors U/U/U, majority U
- CAMJCW5o...: classifier W2, auditors F/U/U, majority U
- CsUuToUB...: classifier E, auditors S/S/S, majority S
- D4dpAsrR...: classifier W2, auditors F/F/F, majority F
- DNYRJmZu...: classifier W2, auditors U/U/F, majority U
- Db3Fyrbo...: classifier U, auditors E/E/E, majority E
- DsAt1Hyn...: classifier U, auditors S/U/S, majority S
- EFYdWBh6...: classifier W2, auditors F/F/F, majority F
- F6Z7G4WH...: classifier U, auditors E/E/E, majority E
- FLowDnsi...: classifier W1, auditors F/F/F, majority F
- FdKdpz11...: classifier S, auditors S/P/P, majority P
- FiyPnPU7...: classifier W2, auditors P/U/U, majority U
- GYHPVwni...: classifier E, auditors E/S/S, majority S
- GgN3jfbg...: classifier W2, auditors F/S/W2, majority NO_MAJORITY
- GorDnf8X...: classifier W1, auditors P/P/P, majority P
- NtDaaTE8...: classifier E, auditors U/U/U, majority U
- pumpgrWR...: classifier U, auditors S/S/S, majority S
- usns9Fif...: classifier E, auditors U/U/U, majority U
- 5dvXTZ5q...: classifier ALIVE, auditors U/F/ALIVE, majority NO_MAJORITY
- BPxxfRCX...: classifier ALIVE, auditors W2/ALIVE/U, majority NO_MAJORITY
- Hg5Ja55T...: classifier ALIVE, auditors F/F/F, majority F
- HmjCoarL...: classifier ALIVE, auditors F/ALIVE/F, majority F
- LLYuwZ33...: classifier ALIVE, auditors ALIVE/F/F, majority F
- NKEda5nH...: classifier ALIVE, auditors ALIVE/W1/F, majority NO_MAJORITY
- Xsc9qvGR...: classifier ALIVE, auditors ALIVE/W2/W2, majority W2
- pumpCmXq...: classifier ALIVE, auditors U/ALIVE/W2, majority NO_MAJORITY
- Agreement of the auditors' majority with the classifier, dead cases: 74% (95% CI 66 to 81%, n=120). No majority: 3. Dead cases the auditors called alive: 0.
- Alive controls the auditors' majority called dead: 8 of 20 (40% (95% CI 22 to 61%, n=20)). The death test called none of the 60 controls dead, so on these the AI auditors are stricter than the death test. The controls were chosen from vitals (reserve at least $50,000, 24h volume at least $5,000); auditors who disagreed read the day candles and trader totals, which for several of these tokens show near-zero volume beside a large pool, or contradict each other. That is a data-quality finding about those tokens, not evidence they are dead.
- Audit history: the first pass lost about 107 auditor files when the working disk filled. Those pairs (auditor 2 on 97 cases, auditor 3 on 10) were re-run by fresh auditor agents under the same rules and the same independence instructions. Each auditor saw only the README and the bundles.
- Fleiss' kappa between auditors (all labels): 0.79 (95% CI 0.72 to 0.85).
- Fleiss' kappa, dead causes only: 0.82 (95% CI 0.75 to 0.88).

### By classifier cause

| Cause | n | Majority agrees | Agreement |
|---|---|---|---|
| D | 8 | 8 | 100% (95% CI 68 to 100%, n=8) |
| E | 9 | 1 | 11% (95% CI 2 to 43%, n=9) |
| F | 30 | 30 | 100% (95% CI 89 to 100%, n=30) |
| P | 11 | 9 | 82% (95% CI 52 to 95%, n=11) |
| S | 36 | 35 | 97% (95% CI 86 to 100%, n=36) |
| U | 9 | 2 | 22% (95% CI 6 to 55%, n=9) |
| W1 | 9 | 4 | 44% (95% CI 19 to 73%, n=9) |
| W2 | 8 | 0 | 0% (95% CI 0 to 32%, n=8) |

### Confusion pairs (classifier to auditor majority), largest first

- S -> S: 35
- F -> F: 30
- ALIVE -> ALIVE: 12
- P -> P: 9
- D -> D: 8
- E -> U: 6
- W2 -> U: 4
- U -> E: 4
- ALIVE -> NO_MAJORITY: 4
- W1 -> W1: 4
- U -> S: 3
- ALIVE -> F: 3
- W1 -> S: 2
- U -> U: 2
- E -> S: 2
- W2 -> F: 2
- W1 -> NO_MAJORITY: 1
- P -> U: 1
- P -> NO_MAJORITY: 1
- E -> E: 1
- W2 -> S: 1
- W1 -> F: 1
- S -> P: 1
- W2 -> NO_MAJORITY: 1
- W1 -> P: 1

Full rows with each auditor's one-line reason are in `data/public/v1/audit.json`.

### Blind audit: rules v1.2 against the same labels (post hoc)

The auditors read raw evidence plus the v1.1 rule text and never saw a v1.2 label. v1.2 was written after seeing where v1.1 disagreed with them, so agreement here is not an out-of-sample test of v1.2 and is biased upward. The auditors are AI agents, not humans.

- v1.1 agreement with the auditors' majority on the 114 sampled dead cases still in the cohort: 76% (95% CI 68 to 83%, n=114).
- v1.2 agreement on the same cases: 82% (95% CI 74 to 88%, n=114). v1.2 does not improve agreement with the auditors: its changes are principled gates and exclusions, not tuning to them.
- 6 sampled cases are excluded in v1.2 (old tokens re-pooled, or peak after death).
  - U -> S: 5
  - U -> E: 4
  - U -> F: 3
  - U -> P: 2
  - U -> W1: 2
  - P -> NO_MAJORITY: 1
  - S -> P: 1
  - E -> S: 1
  - U -> NO_MAJORITY: 1
<!-- extras:end -->
