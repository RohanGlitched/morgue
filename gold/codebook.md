# Morgue gold-set codebook (rules v1.0)

You are labelling how a dead Solana token died, from an evidence packet. You do **not** see Morgue's verdict. Pick one underlying cause, or **U** when the evidence does not point clearly to one. Then give a confidence (low, medium, high) and one sentence of reasoning.

Read the packet in this order: the minute chart around the peak, the liquidity events, the top traders, the collapse-window sells. Open Solscan when something looks odd.

## Causes

| Code | Pick it when |
|---|---|
| **W1** | Most of what was left in the pool was **removed as liquidity** in a short window (about two days), by the developer address or by whoever first added liquidity. The price then froze. |
| **W2** | Same as W1, but the remover is some other wallet. |
| **P** | Wallets that show **sells but no buys** in the top traders took most of the realized profit, and the price fell 90% within a day. |
| **D** | The **developer address** (given in the packet) took a large share of profit (about a quarter or more) or of the big sells during the collapse. |
| **E** | Wallets that **bought very early** (average buy price under a tenth of the peak) took most of the profit, and the price fell fast. |
| **S** | A **stampede**: a fast fall with many sellers (20 or more selling $500 or more) and no single wallet dominating. |
| **F** | **Faded**: no shock. Trading thinned out over days or weeks; profits spread across many wallets. |
| **U** | Evidence is missing, contradictory, or fits two causes equally. Say which two. |

## Rules of thumb

- Label the **underlying** cause, not the speed. Speed (sudden, rapid, slow, drained) is recorded separately.
- A token can show two patterns at once (for example liquidity removed and pre-held supply sold in the same minutes). Pick the one that took more money out; if you cannot tell, pick U and name both.
- "No purchase recorded" is what Coingecko shows. It may mean tokens received by transfer or bought on the bonding curve before graduation. Label the pattern, not intent.
- Never write words like scam, rug, insider or fraud in your reasoning. Describe what the data shows.
- Do not look up the token on Morgue's site while labelling.

## Public cases (up to 20, added by hand)

Resolve each mint on Solscan before adding; never guess a mint. Candidates inside the window: Bubblemaps Intel Desk case 107 (ORBIT, BORLY and others, Oct 20 to Nov 10 2026), case 104 (GP, CRACKER), Rugburn's USWR (Jul 26 2026), entries on therektm.com. Add them to `split.json` under `public` with their source link, alternating between `train` and `test` so the split ends at 60/60.

## Procedure

1. `split.json` (seeded) is committed before anyone labels. Do not edit it.
2. Rater A and rater B label all packets independently on `/label` and export a CSV each (`labels-a.csv`, `labels-b.csv`).
3. Disagreements are adjudicated together and written to `adjudicated.csv` with a one-line reason.
4. Thresholds and the probability table may be tuned on the `train` ids only. The `test` ids are scored once and that run is published first, misses first.
