# Morgue — product and design spec (Dec 2 2026)

Track: Analytics, Data & Media (Long Tail, Coingecko API x Superteam). Deadline Dec 15 23:59 UTC = **Dec 16 05:29 IST**; our submit target **Dec 15 18:00 IST**.
Inputs read: `../BRIEF.md`, `RESEARCH.md`, PLAYBOOK Parts A–F, N, Q, R. Spikes: `spikes/` (scripts + derived JSON; `raw*/` folders hold raw API responses and must stay out of the public repo).

**One line.** Morgue is the Solana coroner's office: for notable dead Solana tokens it records *how* each died (mechanism), *what most probably caused it* (with a probability, or "undetermined"), *when*, and *which wallets realized profit*, publishes cause-specific mortality statistics ("Causes of Death on Solana, Q4 2026"), issues a death certificate per token, and lets anyone paste a wallet to see their own graveyard and bury the dead (burn + close the token account, rent comes back to them, Morgue takes no fee).

**Named user, next week.** (1) A Solana holder with 40 dead memecoins clogging their wallet: sees why each died and gets SOL back in two clicks. (2) A crypto journalist/newsletter writer who needs a citable number on "how Solana tokens die" with an interval and a method page. (3) Paying: wallet apps and tax tools that need a per-token death record (date, cause, evidence tx hashes) through an API.

---

## 0. What the research changed (read this first)

| Before (RESEARCH.md) | After spikes on real data (Dec 2, 750 Analyst calls + keyless + RPC) |
|---|---|
| "Insider liquidity withdrawal" is the headline rug | **Pump.fun graduates on PumpSwap almost never have liquidity events at all**: 20 of 22 graduated pools returned an empty `liquidity_events` list (the migration deposit is not an event and the LP is locked/burned). On those tokens nobody "pulls" liquidity; they are sold into. Withdrawal is the dominant mechanism on manually created PumpSwap pools and on Meteora DAMM v2 (22 of 44 dead sample pools). This split is itself headline finding #1. |
| Insider sell-off = wallets with low avg buy | Strongest signal found: **profit taken by wallets with zero recorded buys** (`top_traders.total_buy_count = 0`). CLAUDIO: 4 such wallets realized $103.8k = 89% of all positive realized PnL, and price fell 90% six minutes after graduation; SOL2: 96%, nine minutes; WLM: 68%, five minutes. New cause **P "pre-held supply dumped"**. Wording stays factual: "no purchase recorded by Coingecko", never "insider". |
| Developer = `developer_address` | `developer_address` is **shared across unrelated tokens** (one address `yHCx…6PRe` is listed on 7 of 71 sample tokens, including large living ones). Developer attribution must carry a "shared developer address" flag and can never be the sole basis of a cause. |
| Time of death = last trade | Dead pools keep getting dust trades: **33 of 44 dead sample pools had a sub-$25 trade on Nov 25 2026** (a sweeper bot), and token `last_trade_timestamp` disagreed with pool candles on several tokens. Time of death = collapse time (close-based, minute candles) and "last breath" = last day with volume ≥ max($100, 0.5% of peak daily volume). Last trade is shown, labelled "last recorded trade (may be a bot)". |
| A pool dying = a token dying | Many megafilter "dead" pools are side pools of living tokens (e.g. `X / ANSEM` DAMM v2 pools whose base tokens hold $100k+ reserves). **Death is decided at token level** (`tokens/multi?include_inactive_source=true&include=top_pools`: total reserve across pools + last trade). |
| Peak liquidity ≥ $50k as notability | Graduation liquidity is mostly $5–16k (LaunchLens data, p90 $16.4k), and wash-traded pools show $11M "peak volume" with $3k of realized profit. Notability = **real money in**: sum of `total_buy_usd` over the top 50 traders ≥ $25k, plus holders-chart peak ≥ 100. |
| Market crash as an individual cause | Not identifiable per token. Moved to **Part II contributing condition** on the certificate and to a **population-level excess-mortality** analysis (deaths per day vs baseline during SOL drawdown weeks), which is how epidemiology handles heat waves. |
| Copycat as a cause | Contributing condition only (name/symbol collides with an older, larger token). |
| Rent 0.002 SOL per account | **Rent was cut by SIMD-0437 steps 1–2 (Sep 2026): new SPL accounts lock 1,488,440 lamports, Token-2022 1,513,840 (1,574,800 with transfer-fee extension); accounts opened before Sep 3 hold 2,039,280.** Closing returns the account's actual lamports, so Morgue reads each account's lamports and never hard-codes rent. Pump.fun mints are now Token-2022 (570 of 1,440 accounts in a sampled wallet). |
| Fresh deaths can be autopsied now | Beta endpoints lag: EMBER (died Dec 1) had an empty `top_traders` profit picture a day later. **Bodies are held 72 hours before autopsy**; fresher deaths show "Autopsy pending". |

---

## 1. Rivals and how Morgue differs

Read in full (cloned Dec 2): `Charles98-deg/long-tail-autopsy` ("Trending Autopsy") and `tekun/launchlens`.

| | Trending Autopsy | LaunchLens | **Morgue** |
|---|---|---|---|
| Question | Does entering Coingecko's onchain trending list raise the 72 h probability of liquidity collapse vs matched non-trending pools? (pre-registered causal study) | What usually happens to new graduates; 0–100 "risk context" score for a live token | **Why did this dead token die, when, and who realized the profit?** Cause-specific mortality for the population |
| Unit / time | Pool, 72 h after trending entry | Token at/after graduation (alive) | Dead token, whole life (May 16 → Dec 1 2026 cohort) |
| Output | Live board, ledger with statuses, one finding with CI, citation kit. As of Dec 2: collector only, synthetic tests, "no real Solana response collected yet" | Static GitHub Pages report, per-token pages, terminal CLI | Report, drawer wall of cases, case files, death certificates (OG images), wallet graveyard, burial (real mainnet tx), Blink, API |
| Outcome definition | Binary collapse (L and T ≤ 20% of t0); explicitly does **not** separate removal from price crash | Return buckets (−50%, 2x) | 7 underlying causes + 4 mechanisms + 8 contributing conditions, with probabilities and "undetermined" |
| Coingecko endpoints | trending/new pools, pools/multi, tokens/multi, OHLCV, liquidity_events, megafilter (controls) | tokens/multi, token pools, token info, pool OHLCV, new_pools, dex pools, simple/price | megafilter, tokens/multi (+inactive source, top_pools), token info, pool OHLCV day/minute/second, liquidity_events, top_traders, top_holders, holders_chart, token trades/range, pool composition, wallet pnl, wallet balances, categories, coins market_chart, `/key` |
| Solana | "All data is Solana"; RPC cross-check table | "All data is Solana" | Wallet scan (RPC), **burn + closeAccount transactions signed by the user**, burial register indexed from chain, Blink/Action, Sign-In-With-Solana disputes |
| Not building | Wallet connect/signing, actions | Wallet, actions | — |

Overlap and adjustments:
- Both rivals use the word "autopsy"; Trending Autopsy has it in its name. **Morgue never uses "autopsy" in its title, tagline, H1 or README headline** (PLAYBOOK N10). Our vocabulary: case file, death certificate, probable cause, coroner, register, drawer.
- Trending Autopsy's point that USD liquidity mixes removal and price falls is right; Morgue answers it with *removal share from recorded events + post-death pool composition* (§3.3), which it does not attempt.
- LaunchLens is pre-death risk context; Morgue is post-death cause attribution. We do not ship any risk score (keeps us clear of the "screener" and "safety badge" recipes in BRIEF).
- Our spike sampled tokens from LaunchLens's CC BY 4.0 dataset; **the shipped cohort is our own enumeration from megafilter** (§2). If we cite their dataset anywhere, attribute it.
- Other saturated areas (BRIEF): launchpad survival studies (11 repos) — Morgue reports survival only as context in the Lexis chapter; the product is cause, profit attribution and burial.

---

## 2. Cohort construction

### 2.1 Definitions
- **Population**: Solana tokens whose primary pool (highest lifetime volume) is on **PumpSwap** (`pumpswap`) or **Meteora DAMM v2** (`meteora-damm-v2`), pool created **May 16 – Nov 15 2026** (liquidity events exist from May 2026; ≥ 14 days to observe death). Base token must not be SOL, a stablecoin or an LST (reuse a major-token list; Trending Autopsy's Sanctum-derived list idea is sound).
- **Notable**: top-50 traders' `total_buy_usd` sum ≥ **$25,000** AND holders-chart peak ≥ **100**. (Calibrated on the spike: 30 of 44 dead sample pools pass; wash pools with $1M "volume" and $3k profit still pass on money-in, so wash is flagged separately as X7.)
- **Dead** (token level, snapshot time S): `total_reserve_in_usd` < $1,000 across all pools AND 14-day volume < $1,000; or no day with volume ≥ max($100, 0.5% of peak daily volume) in the last 14 days and reserve < $5,000. Alive tokens are right-censored at S.
- **Time of collapse** (the certificate's time of death): first minute close ≤ 10% of the peak minute close after which no close exceeds 30% of that peak (close-based; candle lows are ignored because thin pools print absurd wicks: v0 rule using lows flagged 1-minute collapses on tokens whose closes never moved). For drained pools (price frozen, liquidity gone), time of death = timestamp of the largest removal.
- **Last breath** = last day with volume ≥ threshold. **Last recorded trade** = shown, flagged as possibly a bot.
- **Excluded and counted** (shown in a "not admitted" box on the report): staged/wash pools where the same wallet added and removed all liquidity within 48 h and top-50 profit < 1% of money in; tokens with fewer than 3 traders; tokens whose primary pool is on another DEX (Raydium LaunchLab, CPMM, DLMM) — `liquidity_events` returns 400 "not tracked for this network or DEX" there (verified).

### 2.2 Enumeration (verified on Dec 2 with the Analyst key)
`GET /onchain/pools/megafilter?networks=solana&dexes={pumpswap|meteora-damm-v2}&sort=pool_created_at_desc&pool_created_hour_min={h}&pool_created_hour_max={h+24}&holder_count_min=300&page={n}`
- Megafilter **does return dead pools** (reserve $0) and old ones (200-day slice returned May 16 pools). 20 per page; page 50 still worked on DAMM v2.
- One-day slice, no holder filter: PumpSwap **118 pools/day** (matches pump.fun's ~120 graduations/day), DAMM v2 ~**1,000–1,300/day** (mostly empty bot pools).
- With `holder_count_min=500`: PumpSwap 15/day (Nov 1 slice), 29/day (Jul 4 slice); DAMM v2 17 and 16. With `holder_count_min=100`: 58 and 240.
- Caveat found: megafilter's holder count is not the current count (DAMM v2 pools with `holder_count≥500` had 5–12 holders in token info today but 900–2,200 at peak in `holders_chart`). We treat it as a coarse "once had holders" prefilter only and re-check notability with money-in.
- Alternatives checked: `/onchain/categories/pump-fun/pools` (Analyst, sort by creation; page 200 reached only 4 hours back: too dense to walk 200 days), `/dexes/pumpswap/pools` (unlimited pages on Analyst, page 2000 reached Sep 2025, but sorted by current tx count, so no time slicing), `new_pools` (recent only). Megafilter slices are the only time-addressable enumeration.

### 2.3 Pipeline and call budget (Analyst: 500k calls/month, 500 rpm; four specs share it)
| Stage | Endpoint(s) | Calls (est.) |
|---|---|---|
| A. Enumerate 184 one-day slices × 2 DEXes, `holder_count_min=300` (~40 pools/day/DEX) | megafilter | ~800 |
| B. Dedupe base tokens (~11k), token vitals + top pools + last trade | `/onchain/networks/solana/tokens/multi/{≤30}?include_inactive_source=true&include=top_pools` | ~370 |
| C. Dead screen (expect ~60% → ~6.6k), lifetime candles of primary pool | `/pools/{pool}/ohlcv/day?limit=1000` | ~6,600 |
| D. Notability screen (money-in) | `/tokens/{mint}/top_traders?traders=max&include_address_label=true` | ~6,600 |
| E. Full examination of notable dead (expect ~2.6k): info, holders chart, top holders, minute candles around collapse (1–2), second candles for sudden deaths (1), liquidity events (1–3 pages), pool composition (if removals), trades ≥ $500 in the collapse window (1–5 pages) | see §3.2 | ~8 each ≈ 21,000 |
| F. Re-runs (rules change, Dec 13 refresh of new deaths), gold-set extras | — | ~20,000 |
| **Morgue total to Dec 15** | | **≈ 55,000 (cap 100k)** |
- Throughput: at 400 rpm the full first run (stages A–E, ~35k calls) takes ~90 min. Spike latency: median 586 ms, p90 1.2 s.
- Live product load: graveyard scans cost `ceil(unknown mints / 30)` calls + 1 wallet PnL call per wallet (cached 6 h per mint); a 1,440-account bot wallet is capped at the first 300 accounts with "Scan the rest".
- Budget guard: `GET /key` every 500 calls; stop non-essential stages if remaining < 20% of monthly credits or Morgue's own counter passes 100k.

### 2.4 Response shapes recorded (spikes/raw_pro, examples in `spikes/autopsy_v1.json`)
- `liquidity_events` item: `block_number, tx_hash, tx_from_address, block_timestamp, kind (add|remove), base/quote_token_address, base/quote_token_amount (always positive), base/quote_token_price_in_usd, volume_in_usd`; cursor pagination (`meta.next_cursor`), `per_page` ≤ 50; no time filter. Initial pool deposits are not events (DAMM v2 pools show removes with no prior add).
- `top_traders` (≤ 50, beta): `address, name, label, type, realized_pnl_usd, unrealized_pnl_usd, token_balance, average_buy_price_usd, average_sell_price_usd, total_buy_count, total_sell_count, total_buy/sell_token_amount, total_buy/sell_usd, explorer_url`.
- `top_holders` (≤ 40 on Solana): `rank, address, label ("LP" for the pool vault), amount, percentage, value`, plus PnL fields with `include_pnl_details=true`. On dead pump.fun tokens the LP vault often holds 99.9% of supply (everyone sold into the pool).
- `holders_chart?days=max`: weekly `[timestamp, count]` pairs.
- `token info`: `developer_address, developer_holding_percentage, launchpad_details {graduation_percentage, completed, completed_at, migrated_destination_pool_address}, mint_authority, freeze_authority, is_honeypot ("unknown" on Solana), gt_score(+details), holders {count, distribution_percentage}`. No creation date.
- `tokens/multi?include_inactive_source=true`: adds `last_trade_timestamp` for tokens with no swap in 7 days.
- `trades/range` (token or pool): `from`/`to` required, window ≤ 30 days, cursor pagination, `trade_volume_in_usd_greater_than`, each trade has `tx_from_address, kind, volume_in_usd, price_from_in_usd, block_timestamp, tx_hash` (+ pool for token trades).
- Pool OHLCV: `[ts, o, h, l, c, v]`, newest first, ≤ 1000 per call, ≤ 6-month range per call, `minute` aggregates 1/5/15, `second` 1/15/30, `include_empty_intervals`.
- Wallet PnL (`/onchain/wallets/{a}/pnl?networks=solana`) **works on Solana**: per token `realized_pnl_usd, average_buy/sell_price_usd, total_buy/sell_usd, counts`. Wallet balances (`/onchain/wallets/{a}/balances?networks=solana`) gives per-holding `price_usd, value_usd, total_reserve_in_usd` (50/page).
- Keyless GeckoTerminal (`api.geckoterminal.com/api/v2`): pools lists capped at 10 pages (401 beyond), `liquidity_events` 401, trades only last 24 h, token info OK, ~1 call per 2.6 s before 429. Fine for development, not for the cohort.

---

## 3. Cause of death: classifier v1

### 3.1 Certificate structure (borrowed from the US Standard Certificate of Death)
- **Part I(a) Immediate cause = mechanism** (always determinable): `Sudden collapse` (−90% in ≤ 10 min), `Rapid decline` (≤ 24 h), `Slow decline` (> 24 h), `Drained` (pool emptied, price frozen: no trades above threshold after the last removal).
- **Part I(b) Due to = underlying cause** (probable, with probability, or Undetermined).
- **Part II Other significant conditions** (contributing, never the underlying cause on their own).
- **Manner of death**: always the same line: "Not determined. Morgue reports mechanisms, not intent." (Real certificates have homicide/accident/natural; we refuse to assign intent. This is the legal posture and the dark wit in one line.)

### 3.2 Underlying causes (Morgue cause codes)
| Code | Cause (public name) | Rule v1 (all thresholds published, versioned) | Data needed |
|---|---|---|---|
| **W1** | Liquidity withdrawn by the developer address or the pool's first liquidity provider | removal share ≥ 50% (§3.3) within 48 h ending at the largest removal, remover = `developer_address` or sender of the earliest `add` | liquidity_events (`tx_from_address`), pool composition, token info, day/minute OHLCV |
| **W2** | Liquidity withdrawn by another wallet | same share rule, remover is neither | same |
| **P** | Pre-held supply dumped | wallets with `total_buy_count = 0` and positive realized PnL take ≥ 50% of all positive realized PnL in the top 50 AND mechanism is sudden/rapid | top_traders, minute OHLCV, trades/range (window sellers) |
| **D** | Developer-address selling | `developer_address` takes ≥ 25% of positive realized PnL, or ≥ 25% of sell volume ≥ $500 in the collapse window. Downgraded to "possible" if the address is shared (appears as developer on ≥ 3 tokens in our register) | token info, top_traders, trades/range |
| **E** | Early-wallet selling | wallets with recorded buys whose average buy ≤ 10% of the peak daily close take ≥ 60% of positive realized PnL AND mechanism sudden/rapid | top_traders, day OHLCV |
| **S** | Stampede (fast crowd exit) | sudden/rapid, none of W/P/D/E, ≥ 20 distinct sellers ≥ $500 in the window and no single wallet > 15% of window sell volume | trades/range |
| **F** | Faded | slow decline, none of W/P/D/E, no wallet > 15% of positive PnL | day OHLCV, top_traders |
| **U** | Undetermined | top posterior < 0.6, or required data missing (beta endpoint empty, untracked DEX) | — |

Contributing conditions (Part II): **X1** SOL fell ≥ 15% over the 7 days before collapse (`/coins/solana/market_chart`); **X2** mint authority live; **X3** freeze authority live; **X4** developer address held ≥ 20% at death; **X5** shared developer address (≥ 3 tokens in register); **X6** copycat name (exact symbol/name match with an older token with ≥ 10× peak money-in, via `/onchain/search/pools`); **X7** wash-like volume (peak daily volume ≥ 10× top-50 money-in); **X8** collapse within 10 minutes of `launchpad_details.completed_at`.

### 3.3 Removal share (why it is honest)
`liquidity_events` misses initial deposits, so we cannot compute "share of liquidity removed" from events alone. But a dead pool's current reserves are frozen at what was left after the last removal. So:
`removal share = quote removed in window / (quote removed in window + pool quote balance now)`, valid only when no candle above threshold follows the largest removal (else "not computable" → rule cannot fire). Quote balance from `GET /onchain/networks/solana/pools/{pool}?include_composition=true`. Spike: EMBER 1.00 (six removals by the developer address over six hours on Dec 1, each followed by a $1 add, $334,743 total); MEME/SOL 1.00; HOPE/SOL 0.18 (rule correctly does not fire).

### 3.4 Probabilities and "undetermined" (verbal-autopsy method)
- Each case gets indicator values i1…i12 (removal share ≥ 0.5; remover role; zero-buy share ≥ 0.5; developer share ≥ 0.25; early share ≥ 0.6; t90 ≤ 10 min; t90 ≤ 24 h; top window seller ≥ 25%; ≥ 20 window sellers; price frozen after removal; collapse ≤ 60 min after graduation; SOL 7d ≤ −15%).
- Posterior P(cause | indicators) ∝ prior(cause) × Π P(indicator | cause) — InterVA-style, with the conditional-probability table **published in the docs** (v1 hand-set from spikes; v2 estimated with Laplace smoothing on the training half of the gold set).
- Certificate shows "Probable cause" if top posterior ≥ 0.6; "Possible causes" listing the top two if 0.4–0.6; else "Undetermined" with what was missing. Undetermined is shown, counted and charted, never forced.
- Population cause fractions (CSMF) = sum of individual posteriors (not hard counts), 95% interval by bootstrap over tokens (2,000 resamples). Also a **calibrated CSMF** using the gold-set misclassification matrix (CalibratedVA-style correction), shown side by side with the raw one; the WHO verbal-autopsy literature finds population fractions more reliable than individual calls, and we say so on the page.

### 3.5 Hand test on real dead tokens (Dec 2, rules v1, cached data; full table `spikes/rules_v1_out.tsv`)
| Token (mint prefix) | DEX / origin | What the data shows | v1 verdict |
|---|---|---|---|
| EMBER `3Mons…` | PumpSwap, non-pump pool | 6 removals by the developer address in 6 h, $334,743; developer holds 90.35%; 1,995 holders; $30.6M 24 h volume with 1,985 buyers and 31 sellers; price frozen | W1 (1.00) — but top_traders still empty → held as "Autopsy pending" until 72 h |
| CLAUDIO `HMJg…` | pump.fun → PumpSwap | −90% 6 min after graduation; 4 zero-buy wallets realized $103.8k (89% of profit), the largest $28,240; holders 148 → 17 | P |
| SOL2 `HdPx…` | pump.fun → PumpSwap | −90% at minute 9; 9 zero-buy wallets 96% of profit | P |
| WLM `DH5L…` | pump.fun → PumpSwap | −90% in 5 min; zero-buy share 68% | P |
| RFC `DRnn…` | pump.fun → PumpSwap | developer address top trader: realized $30,052 (57% of profit), avg buy 4% of peak, 159 sells; address shared across 7 tokens | D (0.63; X5 flag → "possible") |
| MIKA `3fDm…` | pump.fun → PumpSwap | $206k money in, slow decline over 2 weeks, profits spread (top wallet $34k, zero-buy 1%, developer 0) | F |
| SCAM `4iMg…` | pump.fun → PumpSwap | −90% in 3 min; deployer removed $38.8k it had added post-graduation (share 0.99) AND zero-buy wallets 85% of profit | U (W1 0.51 / P 0.49) → shown as "Possible: W1, P" |
| ICG `36N3…` | pump.fun → PumpSwap | same compound pattern, W1 0.56 / P 0.44 | U |
| whitepaper `ENtD…` | pump.fun → PumpSwap | −90% in 4 min; window sells spread (top 3 sellers 11% each); $134k money in | U under v1 (31 trades ≥ $1k in the window, sellers not yet counted at the ≥ $500 threshold S needs) → S candidate |
| THRONG `FQbU…` | pump.fun → PumpSwap | −90% over 310 min; top sellers 7–8% each | U → S candidate |
| MEME/SOL `9z6w…` | DAMM v2 | developer address removed 100% 7 min after peak; same address deployed 2 other dead pools that day | W1 + X5 |
| Mincho, HACKERTUBE, MUSA | DAMM v2 (Nov 1) | developer removal, 100% share, −90% in 1–19 min, $28–67k money in | W1 |
| Tate/SOL `7B7d…` (+8 similar Jul 4 PumpSwap pools) | manual PumpSwap pool | developer removed $195k; peak day volume $11.2M vs top-50 money-in $1.97M and profit $3.4k | W1 + X7 (wash) |
Sample verdicts among 44 dead pools: W 22, U 10, F 8, D 2, P 1, E 1 (the megafilter half of the sample is withdrawal-heavy by construction; the pump.fun half has no W at all). These are spike numbers, never published as results.

### 3.6 Validation
- **Gold set: 120 cases.** 100 stratified random cohort deaths (≈ 15 per predicted cause incl. U, drawn by a seeded script) + ≤ 20 public cases inside the window with resolvable mints (Bubblemaps Intel Desk case 107 "ORBIT, BORLY and 18 others", Oct 20–Nov 10 2026; case 104 GP/CRACKER; Rugburn's USWR, Jul 26 2026; therektm.com rug list entries; resolve each mint on Solscan, never guess). Pre-May public cases (NYC Token, TROVE, LIBRA) lack liquidity events and are used only as a qualitative appendix.
- **Labelling**: two raters label from an evidence packet (minute chart, liquidity events table, top-50 traders table, collapse-window sells, Solscan links) **without seeing Morgue's verdict**, using a one-page codebook (the cause definitions above in plain words). Cohen's kappa published; disagreements adjudicated and logged.
- **Split and pre-registration** (PLAYBOOK R8): commit rules v1, codebook and the seeded split before labelling; tune thresholds/CPT on 60 training cases only; score the 60 held-out cases once and publish that run first, misses first. Changes made after reading misses are listed below the table with re-scores.
- **Published metrics**: 7×7 confusion matrix; per-cause sensitivity and PPV; **CSMF accuracy** (Murray et al.: 1 − Σ|true − predicted| / (2(1 − min true))); share undetermined; kappa.
- **Ground truth independence** (PLAYBOOK R1): the gold-set packet builder imports none of the classifier code.

---

## 4. Who profited (facts, not accusations)

- Source: `top_traders` (≤ 50, beta) sorted by realized PnL, plus collapse-window sells from `trades/range` (≥ $500). Every figure carries "Coingecko top traders, retrieved {date}" and the Solscan link from `explorer_url`.
- Case file shows the top 3 wallets as rows: `7xK…9fQ realized $48,210 · bought for $2,140 in 4 purchases at an average $0.000021 · sold $50,350 in 31 sales · 0 purchases recorded` (no middle-dot strings in UI; fields are form cells). Factual tags only: "listed by Coingecko as this token's developer address", "no purchase recorded", "average buy under a tenth of the peak price", "sold in the collapse window", Coingecko's own address label if present.
- Aggregates: "The 50 largest traders put in $X. Wallets that ended in profit took $Y; wallets that ended in loss lost $Z." Always "of the 50 largest traders"; totals are lower bounds.
- **Forbidden words on any address**: scammer, rugger, insider, thief, fraud, guilty. Cause names describe mechanisms ("Liquidity withdrawn by the developer address") not intent.
- Footer on every case file: "These are onchain facts reported by Coingecko's API. They are not findings of wrongdoing. If you control one of these addresses and think the record is wrong, file a correction." **Corrections**: the address owner signs a Sign-In-With-Solana message on `/corrections`; the case gets a visible "Disputed by the address owner on {date}" note and a human review within 72 h; data errors are fixed and logged in the changelog.
- Personal graveyard line: "The wallet that realized the most from tokens in your graveyard: 7xK…9fQ ($48,210 across 3 of your tokens)." Facts, linked.

---

## 5. Your graveyard (wallet) and burial

### 5.1 Scan
1. Address pasted or wallet connected (Wallet Standard; Phantom, Solflare, Backpack). Base58 validation before any call.
2. Server `getTokenAccountsByOwner` for **both** programs (`Tokenkeg…` and `TokenzQd…`), `jsonParsed`, via a server-side RPC (Helius free tier; public RPC as fallback). Spike: 870 SPL + 570 Token-2022 accounts in one wallet; fields used: `pubkey, lamports, mint, tokenAmount, state (initialized|frozen), extensions (immutableOwner, transferFeeAmount…)`.
3. Exclude NFTs (decimals 0 and amount 1), wSOL, stablecoins.
4. Match mints to the Morgue register (static JSON, free). Unknown mints → `tokens/multi` (30 per call, `include_inactive_source=true`) and the same death test → "Dead (provisional, not yet examined)" or "Alive".
5. `GET /onchain/wallets/{address}/pnl?networks=solana` for what the wallet put in and took out per token (when the address is the wallet's own trading address).
6. Result header: "Your graveyard: 23 tokens. You put in $1,204 and took out $96. Leading cause: pre-held supply dumped (9). 0.0346 SOL of rent is locked in these accounts." Below: grouped by cause, each row a small toe tag with ticker, cause, date of death, balance, value now, rent in the account (exact lamports), link to the case file.

### 5.2 Bury (burn + close)
- **Selection**: nothing preselected. Each row has its own checkbox; "Select all dead" exists but needs a second confirm. Alive tokens cannot be selected ("Still trading: not eligible for burial"). Provisional deaths need an extra tick.
- **Per-row eligibility** (disabled with a visible reason, PLAYBOOK C2): frozen account ("Frozen by the token's freeze authority: cannot be burned"); close authority not the owner; Token-2022 confidential-transfer balances; value ≥ $5 ("Worth $12.40 now; sell it instead or tick to bury anyway"); Token-2022 `transferFeeAmount.withheldAmount > 0` → prepend permissionless `HarvestWithheldTokensToMint` for that mint (verify on mainnet day 1; disable the row if it fails in simulation).
- **Instructions** per account: `BurnChecked(amount = full balance, decimals)` then `CloseAccount(destination = owner)`, using the account's own program id (SPL or Token-2022). If balance is 0, CloseAccount only.
- **Batching**: v0 transactions, **8 accounts per transaction** (estimate ≈ 330 bytes fixed + ≈ 87 bytes per account against the 1,232-byte limit; confirm by serialising on day 7 and lower to 6 if Token-2022 harvest instructions are added), `ComputeBudget.setComputeUnitLimit(200_000)` + priority fee from `getRecentPrioritizationFees` (cap 50k micro-lamports/CU), one Memo instruction, simulated before signing; `signAllTransactions`; sent sequentially with confirmation; per-transaction progress with Solscan links; partial failures reported per row, never silently retried.
- **Memo** (spl-memo v2, no extra accounts): `morgue bury v1 cases=26-0412,26-0413 cert=sha256:9f3a…(first 16 hex)`.
- **Burial register**: every burial transaction also lists Morgue's register address as a read-only, non-signer key on the first `CloseAccount` (Solana Pay "reference" pattern), so `getSignaturesForAddress(register)` lists all burials with no database. Verify on day 1 with a dust token that the token programs accept the extra key; fallback is a 0-lamport SystemProgram transfer to the register address (adds one writable key). Public page: "Burial register: 312 tokens buried by 41 wallets, 0.47 SOL returned." All numbers from chain.
- **Irreversible warning** (final dialog, typed in plain words): "This burns 1,206,967 SOL2, 656,105 CLAUDIO and 4 more, then closes 6 accounts. Burning cannot be undone. 0.00907 SOL will return to your wallet." Checkbox "I understand burning cannot be undone" + button "Bury 6 tokens". Success: "Buried 6 tokens. 0.00907 SOL returned to your wallet." with transaction links. Same verb from button to toast (PLAYBOOK A5).
- **Fees and safety**: Morgue takes **no fee** (Sol Incinerator charges about 2%, Solana Tracker 1%); network fee ≈ 5,000 lamports + priority ≈ 2,000 lamports per transaction (≈ 0.000007 SOL), shown before signing. Transactions are built server-side, simulated, and every instruction is listed in plain words in the confirm dialog. No `Approve`/delegate instructions ever. The server never holds keys.

### 5.3 Blink / Action
- `GET /actions.json` maps `/case/*` → `/api/actions/case/*`.
- `GET /api/actions/case/{mint}`: icon = the death-certificate OG image; title "Death certificate: $SOL2"; description "Died 25 Nov 2026 17:56 UTC, nine minutes after graduating. Probable cause: pre-held supply dumped (0.82)."; links: **"Bury mine"** (POST builds burn + close for the caller's account of that mint, with memo; error message if the caller holds none) and **"View case file"** (external link).
- Honest status: works on dial.to and in wallets that render Actions; X feed unfurl depends on registry/extension support, which changed after Dialect's 2026 acquisition. Apply to the registry (human task) and do not claim X unfurl unless seen.

### 5.4 Certificate hash
`sha256(canonical JSON of the certificate: mint, rules version, mechanism, posteriors, contributing codes, times, evidence tx hashes, data snapshot id)`; shown on the certificate, included in burial memos, and the day's register root (hash of all certificate hashes) is posted once per day from Morgue's wallet as a memo (≈ 5,000 lamports/day). Secondary feature: hash-anchored receipts are a saturated pattern (12 rival repos), so it is never the pitch.

---

## 6. The publication

### 6.1 "Causes of Death on Solana — Q4 2026" (the home page)
Cohort: tokens born May 16 – Nov 15 2026, examined Dec 13, report v1.0 frozen Dec 14. Headline findings to compute (hypotheses; each one published whatever it shows):
1. **Cause-specific mortality fractions** with 95% intervals, raw and calibrated, plus share undetermined.
2. **Cause mix by origin**: pump.fun graduates (LP locked at migration) vs manually created PumpSwap pools vs DAMM v2 (Meteora DBC graduates and others). Spike expectation: withdrawal near zero for pump.fun graduates, dominant elsewhere.
3. **Who profits**: share of realized profit taken by zero-buy wallets, by early wallets, by developer addresses; median top-1 wallet take per death; "for every $100 the 50 largest traders put in, $N came back out".
4. **How fast they die**: distribution of collapse time relative to `launchpad_details.completed_at` (spike: 5–9 minutes for P deaths); age at death by cause (competing-risks cumulative incidence by cause, Aalen–Johansen, alive tokens censored).
5. **When they die**: hour-of-day and weekday of collapses by cause (UTC), with a uniform baseline.
6. **Excess mortality**: deaths per day vs a 28-day baseline during SOL drawdown weeks (in Coingecko's SOL series, SOL fell 21.7% in the 7 days to Nov 15, from $89.7 to $70.2, and 24% from Nov 1 to Dec 2).
7. **Repeat developer addresses**: how many deaths share a developer address with ≥ 2 other deaths (spike: one address on 3 DAMM v2 deaths on Nov 2; another on 7 tokens). Reported as addresses, no names.
8. **What is left behind**: holders still holding at death (holders chart) and the rent locked in their accounts (holders × typical account lamports) — "N SOL of rent is buried in dead tokens", which leads straight into the graveyard.
9. Methods note: dust-bot visits (33 of 44 dead sample pools touched on Nov 25) and why last trade ≠ time of death.

### 6.2 Lexis diagram chapter
Calendar time on x (May 16 → Dec 1), age on y, equal scales so every lifeline runs at 45°. Each token is a line from birth to death, ending in a small square in its cause colour; living tokens run to the right edge as faint lines (censored). Vertical clusters = calendar-time mass deaths (shaded SOL drawdown weeks); horizontal bands = age-specific risk (the dense floor of deaths at age < 1 day). Inset: first 24 hours on an hours scale. Hover/focus a line: "Born 4 Jul 2026, died 4 Jul at 6 h, Liquidity withdrawn by the developer address." Cause filter dims other lines. Canvas for 10k+ lines, SVG overlay for axes and annotations, a data table fallback for screen readers.

### 6.3 Shareability ("would people share it?")
- **Death certificate per token** (`/certificate/{mint}`) and its 1200×630 OG image (Next `ImageResponse`): the form layout, cause stamp, time of death; the thing people post when a token they followed dies.
- **"My graveyard" share card**: tally, money in/out, leading cause, rent reclaimed; address hidden by default (toggle "show my address"). December framing: "Your 2026 in deaths".
- **Weekly obituaries**: top 5 notable deaths of the week as a ready-made X thread (copy button), each linking a certificate.
- **Embeds for media**: `/embed/causes` (CSMF bar with intervals), `/embed/certificate/{mint}`, `/embed/lexis`; iframe snippet + "Cite this" (report version, dataset hash, date, URL), each with Coingecko attribution inside the frame.
- **Burial register** as social proof (real burials, from chain).
- Downloads: derived aggregates CSV/JSON (never raw Coingecko responses).

---

## 7. Business

| Buyer | Job | Why they pay |
|---|---|---|
| Wallets (Phantom, Solflare, Backpack, Jupiter Mobile) | Label dead holdings with cause and date; offer one-tap burial | Dead-token clutter and "where did my money go" support tickets; a cause label is a feature they cannot build from price data alone |
| Crypto tax tools (Awaken, Koinly, CoinTracker, CoinLedger) | Date of death + evidence packet per token for worthless/abandoned-asset treatment | Defensible timestamps and tx-hash evidence per token; "evidence, not tax advice" |
| Launchpads (pump.fun, Meteora DBC partners, bags, Believe, Jupiter Studio) | Their cohort's cause mix as a quality KPI vs peers | Marketing ("fewer withdrawals than average") and abuse detection (repeat developer addresses) |
| Media and research (newsletters, The Block, Messari, Blockworks, academics) | Citable figures, embeds, data exports | Free tier drives distribution; bulk exports and custom cuts paid |
| Risk/analytics tools (RugCheck, Bubblemaps, Birdeye) | Labelled dead-token dataset with validated causes | Training and back-testing their pre-death checks |

| Tier | Price | Includes |
|---|---|---|
| Public record | Free | Report, drawer wall, case files, certificates, graveyard and burial (no fee), embeds with attribution, API 100 lookups/day |
| Pathologist | $49/mo | 25k lookups, bulk 100 mints per call, evidence JSON, CSV export |
| Registrar | $399/mo | 300k lookups, daily new-deaths feed (we push), custom cohort (your launchpad), quarterly private cut |
| Records licence | from $1,500/mo | Tax/wallet integrations, signed evidence packets per token, SLA |
| Pay per record (stretch) | $0.01 USDC per certificate via x402 on Solana | Agents and one-off lookups without an account (mirrors Coingecko's own x402) |
Unit economics: a stored record costs 0 Coingecko calls; a fresh examination ≈ 12 calls. Risk: Coingecko API terms on redistribution and resale of derived data must be checked before pricing goes live; the pricing page says "early access, invoiced manually" until then.

---

## 8. Design system

### 8.1 Territory and principle
Forensic pathology and vital statistics: stainless drawer banks, cold-room tile, manila toe tags and case folders, the death-certificate form with numbered boxes and a guilloché border, a registrar's violet rubber stamp, government statistical bulletins with numbered figures. Dark wit lives in the words ("Bodies are held 72 hours before examination", "Manner of death: not determined"), never in imagery: no blood, skulls, coffins, gore or horror type.
**Principle**: the page is a public office, calm and procedural; the drawer wall is the one theatrical object.

### 8.2 Colour tokens
| Token | Role | Light ("examination room") | Dark ("cold room after hours") |
|---|---|---|---|
| `--tile` | page background | `#E2E8E4` cool celadon hospital tile | `#243034` slate-green cold room |
| `--sheet` | paper: case files, certificates, docs | `#F7F9F6` | `#2E3B3F` |
| `--steel` | drawer fronts, rules, inactive UI | `#A3ACB0` (gradient `#C3CACD → #8E989C`) | `#55636A` (gradient `#66747B → #46545A`) |
| `--ink` | text | `#1E2B38` typewriter blue-black | `#E4EBE7` |
| `--manila` | toe tags, folder tabs, highlights on paper | `#D8BC7E` | `#C2A45F` |
| `--stamp` | the registrar's violet: verdict stamps, primary buttons, focus ring | `#5B3F8F` | `#B49BEA` |
Cause colours (data only, checked with the dataviz validator during build; never used as UI chrome): W `#3E6E8E` drained blue, P `#9A5A2C` rust, D `#7A4E7E` plum, E `#B08422` ochre, S `#4E5C9E` indigo, F `#6E8C78` faded sage, U = `--steel` with a 45° hatch. Contrast (computed): ink on tile 11.6:1, on sheet 13.6:1; stamp on sheet 7.8:1 (white text on stamp buttons 7.8:1); dark ink on dark tile 11.2:1; dark stamp on dark sheet 4.9:1 (AA; used for text ≥ 17 px and the focus ring only); ink on manila 7.8:1.

### 8.3 Type
- **Public Sans** (Google Fonts, variable 100–900): everything set in the voice of a government statistics office (it is the US Web Design System's typeface). Tabular figures (`font-variant-numeric: tabular-nums`) in all tables and counters.
- **Courier Prime** (Google Fonts): only for *typed entries* on forms — values typed into certificate boxes, toe tags and drawer cards. Labels on those forms stay in Public Sans, as on a real form (printed label, typed value). Never used for generic data labels or code-looking chrome.
- Scale (major third, 17 px body): 13.6 / 17 / 21.3 / 26.6 / 33.2 / 41.5 / 51.9 / 64.8. Report title 64.8/1.05 weight 800, −0.02em; section heads 33.2 weight 700 sentence case; body 17/1.55 weight 400, measure ≤ 70ch; figure captions 13.6 weight 500 ("Figure 3. Deaths by hour of collapse, UTC" — numbered because report figures are a sequence). No all-caps labels anywhere; the only uppercase is the certificate's stamped word "PROBABLE", because that is what a stamp is.

### 8.4 Layout concept (desktop 1440)
Left-aligned bulletin on a 12-column grid (max 1200 px), text in columns 1–7, figures may span 1–12, margin notes in 9–12.
```
┌──────────────────────────────────────────────────────────────────────────┐
│ Morgue   Report  Drawers  Your graveyard  Register  Docs  Pricing  [◐]  │
├──────────────────────────────────────────────────────────────────────────┤
│ Causes of Death on Solana                 │  Report v1.0, 14 Dec 2026    │
│ Q4 2026: 2,614 tokens examined            │  Cohort born 16 May–15 Nov   │
│ [ Check your wallet ________________ ][Open graveyard]                   │
├──────────────────────────────────────────────────────────────────────────┤
│ ┌─drawer─┐┌─drawer─┐┌─drawer─┐┌─drawer─┐┌─drawer─┐┌─drawer─┐  ← wall     │
│ │[$SOL2 ]││[$WLM  ]││[$MIKA ]││ ...    ││        ││        │   (36 most  │
│ │ 25 Nov ││ 9 Nov  ││ 2 Nov  ││        ││        ││        │   notable   │
│ └──(=)───┘└──(=)───┘└──(=)───┘└────────┘└────────┘└────────┘   deaths)   │
│ ...3 rows...                               Open all 2,614 drawers        │
├──────────────────────────────────────────────────────────────────────────┤
│ Finding 1  Cause fractions  ████▌ W 31% (27–35)   [figure 1]             │
│ Finding 2  By origin: pump.fun vs DAMM v2  [small multiples]             │
│ ... findings 3–8, each: one sentence, the figure, a "how measured" note  │
├──────────────────────────────────────────────────────────────────────────┤
│ Chapter: Lifelines (Lexis diagram, full width)                           │
├──────────────────────────────────────────────────────────────────────────┤
│ How we examine a token (5-step sequence) │ Validation: confusion matrix  │
│ Not admitted (exclusions) │ Limits │ Cite this │ Embeds                  │
├──────────────────────────────────────────────────────────────────────────┤
│ Footer: sitemap, data sources + Coingecko/GeckoTerminal attribution,     │
│ rules version, dataset hash, changelog, corrections, burial register    │
└──────────────────────────────────────────────────────────────────────────┘
```
Mobile 390 (16 px gutters, no sideways scroll):
```
┌──────────────────────────┐
│ Morgue            ☰  ◐  │
│ Causes of Death on       │
│ Solana, Q4 2026          │
│ 2,614 tokens examined    │
│ ┌──┐┌──┐┌──┐  wall 3×3   │
│ └──┘└──┘└──┘             │
│ [Check your wallet  ]    │ ← primary action right after the visual (B3)
│ Finding 1 ...            │
│ figure (stacked bars)    │
│ ...                      │
│ Lifelines: 0–30 d view   │
│ + "deaths by week" bars  │
└──────────────────────────┘
```

### 8.5 Signature moment: the drawer wall
- **Object**: banks of stainless drawers (4:3 fronts, brushed-steel gradient, 2 px inset seam, a pull handle drawn in SVG, a slide-in card holder). Each bank has a steel nameplate ("Bank C, pump.fun graduates, October 2026"). The wall shows the 36 most notable deaths on the home page and all deaths on `/drawers` (virtualised rows).
- **Drawer card** (manila, Courier Prime typed): ticker large, "Died 25 Nov 2026", "Case 26-0413", a 6 px cause tab in the cause colour on the card's left edge with its code letter. No token logos on the wall (dead-token images are unvetted and sometimes NSFW; logos appear inside the case file only when `is_nsfw` is false).
- **Interaction**: hover/focus → the drawer releases 4 px (the seam shadow widens, handle tilts 8°). Click/Enter → the door hinges open (rotateY −100° about its left edge, perspective 1200 px, 260 ms) and the tray slides out as a sheet inserted below the row (desktop) carrying the case summary: toe tag, mechanism, probable cause with its probability bar, time of death, money in/out, top wallet, buttons "Open case file" and "View certificate". URL becomes `/drawers?case=26-0413` (shareable). Esc or "Close drawer" slides the tray back and shuts the door with a 2 px settle. Only one drawer open at a time; focus returns to the drawer.
- **Arrange by**: date of death, cause, origin, money in; cause filter chips dim non-matching drawers to frosted steel (the wall never reflows — occupancy is the point: "Occupied: 2,614 drawers").
- **Mobile**: 3 columns of smaller drawers, card shows ticker + date + cause tab; tap opens a bottom sheet (the tray, sliding up, drag handle, 90% height), "Close drawer" sticky at its foot.
- **Performance**: CSS gradients + one shared SVG symbol; no images; 60 fps on a mid phone; reduced motion: door/tray replaced by a 120 ms crossfade.

### 8.6 Case file and certificate
- **Case file** (`/case/{mint}`): a manila folder tab with case number, then sheets: (1) toe tag + summary; (2) "Vital signs": lifetime chart (day candles) with the collapse window zoomed to minutes, removals marked as small downward ticks with their tx links, graduation time marked; (3) "Findings": the indicator checklist (each indicator met/not met with its value and the endpoint it came from); (4) "Who profited": top 3 wallets as form rows, then the full top-50 table collapsible; (5) "Liquidity record": events table; (6) "Certificate" preview + hash; (7) "Bury your copy" (if the visitor's connected wallet holds it); (8) corrections notice and data provenance list.
- **Certificate** (`/certificate/{mint}`, print stylesheet A4/Letter): guilloché border in tile green (generated SVG), numbered boxes like the standard form (1 Name of token, 2 Mint address, 3 Date of birth, 4 Date and time of death, 5 Place of death (pool, DEX), 6 Age at death, 7 Informant (Coingecko API, retrieved …), 32 Part I a–b with "approximate interval: onset to death", Part II, 37 Manner of death, Certifier "Morgue rules v1.0", Registrar's hash). Violet stamp "PROBABLE CAUSE 0.82" set at −4°, landing once (scale 1.12 → 1, 180 ms) on first view.

### 8.7 Motion rules
1. One theatrical motion: drawer door + tray. 2. One stamp landing per certificate view. 3. Counters tick once on load (tabular figures, 600 ms). 4. No scroll-triggered fades, no hover lifts on cards, no parallax. 5. Easing `cubic-bezier(.2,.7,.1,1)`, durations 120–300 ms. 6. `prefers-reduced-motion`: all of the above become instant or 120 ms crossfades. Focus ring: 2 px `--stamp` + 2 px offset, always visible.

### 8.8 Docs: "The coroner's manual"
A ring-binder: left index of manila tab dividers (Method, Causes, Validation, Data sources, API, Limits, Changelog), content on sheets. Each cause is a form card "Criteria for W1, Liquidity withdrawn by the developer address" with criteria table, indicator weights, one real example case linked, and known failure modes. "Evidence sources" is a register of every Coingecko endpoint (exact path, parameters, which field we use, plan, calls per case). API reference is "Requesting a record": request specimen, response specimen, errors, rate limits. "What the coroner cannot see": limits (top 50 traders only, beta lag, initial deposits not events, shared developer addresses, untracked DEXes, wash volume, dust bots).

### 8.9 Defaults avoided, and why these choices are Morgue's
| Default | Avoided by |
|---|---|
| Cream `#F4F1EA` + serif + terracotta | Cool celadon tile + steel + typewriter ink; no serif; manila appears only as tags/folders |
| Near-black + one acid accent | Dark mode is a slate-green cold room with two *material* accents (manila paper, registrar violet), neither acid; base is mid-dark, not `#0B0B0B` |
| Broadsheet hairline columns | Structure comes from forms (boxed certificate fields) and steel drawer banks; the report is a single bulletin column with figures |
| SaaS identical rounded cards + grey shadows + gradients | Radius hierarchy by material: steel 3 px, paper 0 with folder tabs, tags 6 px with a punched hole; the only gradient is brushed steel |
| ALL-CAPS tracked eyebrows | Sentence-case heads; real registry numbers (case numbers, figure numbers, form box numbers) where the subject has them |
| "A · B · C" meta strings, "WORD — fragment" labels | Form fields with printed labels |
| Monospace for small data labels | Courier Prime only for typed entries on forms; data labels in Public Sans tabular |
| "→" on links, one highlighted headline word, big-number hero | Hero is the drawer wall itself; links are plain words |
Check against a similar prompt ("dark analytics site about dead tokens"): the generic answer is near-black + red/green + skulls + mono numbers. Every token above is the reverse of that.

---

## 9. Information architecture (top to footer; mobile behaviour)

| Page | Sections in order | Mobile |
|---|---|---|
| `/` Report | Header; title block + report version; wallet input + "Open graveyard"; drawer wall (36); findings 1–8 (sentence, figure, how measured, "cite"); Lifelines chapter; How we examine a token (5 steps); Validation (confusion matrix, CSMF accuracy, kappa, first held-out run); Not admitted (exclusions counts); Limits; Embeds + cite; Burial register summary; Footer | Wall 3×3 then the wallet input; figures stack; confusion matrix becomes per-cause cards |
| `/drawers` | Wall controls (arrange, filter, search ticker/mint); bank nameplates; virtualised drawers; open-drawer tray; "Not admitted" note; footer | 3 columns; bottom-sheet tray |
| `/case/{mint}` | Folder tab + toe tag; summary; vital signs chart; findings checklist; who profited; liquidity record; certificate preview + hash; bury your copy; provenance; corrections | Charts full-bleed with minute-window toggle; tables → cards |
| `/certificate/{mint}` | The form; stamp; QR to case; share/print/embed buttons; OG image route | Form boxes reflow to a single column, box numbers kept |
| `/graveyard` and `/graveyard/{address}` | Address input + connect; scan progress (skeleton rows same size); tally header; share card; rows grouped by cause; bury tray (selection, eligibility reasons, confirm dialog, progress, success with proofs); empty state ("No dead tokens here. Check another address."); error states (RPC timeout, invalid address) | Sticky "Bury N tokens" bar ≤ 64 px; rows 56 px tall (≥ 44 px targets) |
| `/register` | Burials from chain (latest first), totals, daily register roots with memo tx links | List |
| `/docs/*` | The coroner's manual (§8.8) | Tab dividers become a top select |
| `/api` (in docs) | Keys, endpoints `/api/v1/death/{mint}`, `/api/v1/deaths?since=`, `/api/v1/causes`, response specimens, limits | — |
| `/pricing` | Tiers, who pays and why, FAQ (legal posture, data sources), contact | Tiers stack |
| `/about` | Why a coroner, method lineage (WHO verbal autopsy, death certificates, Lexis), team, build log, changelog | — |
| `/corrections` | Sign-in-with-Solana form for address owners; open/closed corrections list | — |
| `/embed/*` | Chrome-less widgets with attribution | Responsive |
Footer on every page: sitemap; "Data provided by Coingecko" linked to https://www.coingecko.com/en/api and "On-chain data provided by GeckoTerminal" (https://www.geckoterminal.com); rules version; dataset hash; last updated; changelog; corrections; burial register; GitHub; scroll-to-top.

---

## 10. Tech

- **Web**: Next.js 15 App Router, TypeScript, on Vercel Hobby (spend cap already on). Report, drawers, cases and certificates are statically generated from the dataset with ISR (`revalidate: 3600`), OG images via `next/og`. Client islands: drawer wall, Lexis (canvas), graveyard + wallet adapter.
- **Ingestion worker**: TypeScript scripts in `worker/` run on a GCP e2-micro VM (free tier) in the user's GCP project, cron daily 02:00 UTC (incremental: last 3 creation-day slices + re-check of censored tokens + new deaths past 72 h). Full run on Dec 3–4 and a refresh Dec 13.
- **Storage** (no shared monthly cap, PLAYBOOK N12): GCS bucket `morgue-register` — `public/` prefix public-read for derived JSON (`v1/index.json`, `v1/cases/{mint}.json`, `v1/report.json`, `v1/lexis.json`, `v1/register.json`), `private/` for raw-response cache (never public: Coingecko redistribution unverified). Estimated 2.6k cases × 6 KB ≈ 16 MB. Vercel reads public JSON over HTTPS (no credentials). Corrections writes go through keyless WIF (Vercel OIDC → GCS) if built; otherwise corrections are emailed and logged by hand.
- **Coingecko client** (`packages/core/cg.ts`, server-only, `import "server-only"`): one gate (≤ 8 in flight, starts spaced 120 ms, ≤ 400 rpm), backoff on 429 honoring `Retry-After` with jitter, request-keyed cache (worker: disk/GCS; web: `fetch` cache + in-memory LRU), per-run call ledger, `/key` guard, plan switch `pro|demo|public` (base URL + header). Never called from the browser.
- **Classifier** in `packages/core/rules/` — pure functions, versioned (`RULES_VERSION = "1.0"`), unit-tested on fixtures from `spikes/` (derived features only), shared by worker and graveyard "provisional" checks.
- **Solana**: `@solana/kit` + `@solana-program/token` / `token-2022` / `memo` / `compute-budget`; Wallet Standard adapter; server RPC proxy `/api/rpc` for reads (hides the Helius key); transaction builder `/api/bury` returns unsigned v0 transactions after simulation.
- **Repo layout**
```
morgue/
  apps/web/app/            (page.tsx report, drawers/, case/[mint]/, certificate/[mint]/ + opengraph-image.tsx,
                            graveyard/[[...address]]/, register/, docs/[[...slug]]/, pricing/, about/, corrections/,
                            embed/[widget]/, api/v1/…, api/bury/, api/rpc/, api/actions/case/[mint]/)
  apps/web/public/actions.json
  packages/core/           (cg.ts, rules/, causes.ts, certificate.ts (hash), solana/ (bury builder), types.ts)
  worker/                  (enumerate.ts, vitals.ts, examine.ts, classify.ts, gold.ts, publish.ts, register.ts)
  gold/                    (codebook.md, split.json seeded, labels-a.csv, labels-b.csv, adjudicated.csv — derived only)
  spikes/                  (python spikes; raw*/ gitignored)
  .env.example  README.md
```
- **Env vars** (`.env.example`, no values): `COINGECKO_API_KEY`, `COINGECKO_PLAN` (pro|demo|public), `SOLANA_RPC_URL` (server), `MORGUE_DATA_BASE_URL` (public GCS URL), `MORGUE_REGISTER_ADDRESS`, `MORGUE_SITE_URL`; worker only: `GCP_PROJECT_ID`, `GCS_BUCKET`, `MORGUE_CALL_CAP`; optional: `GCP_WIF_PROVIDER`, `GCP_SERVICE_ACCOUNT` (corrections writes). Secrets live in Vercel env and the VM's metadata, never in git.

---

## 11. README, demo, judge checklist, plan, human tasks

### 11.1 README plan (cover image first, never a screenshot first)
1. Cover (designed 16:9: the drawer wall + title). 2. One paragraph: what it is, the headline number from the report (number first, PLAYBOOK N10). 3. Live link, video link. 4. "Try it in a minute": open a certificate, paste a wallet (sample address given), bury flow on your own wallet. 5. **How Coingecko API is used**: table endpoint → field → where it appears (every endpoint in §2.4), call budget, attribution. 6. **How Solana is used**: RPC token-account scan (SPL + Token-2022), burn + close transactions signed by the user (with real mainnet tx links), burial register via reference key, daily memo root, Blink, Sign-In-With-Solana corrections. 7. Method summary + link to the manual; validation numbers (held-out first). 8. Run locally: `pnpm i`, `cp .env.example .env.local`, `pnpm dev` (reads the public dataset, works without a Coingecko key; graveyard live checks need a key); worker: `pnpm worker:examine --since 2026-05-16`. 9. Screenshots (3: certificate, case file, graveyard) + one GIF of a drawer opening. 10. Limits. 11. Built from Dec 1 2026 (commit history). 12. Licence, data attribution.

### 11.2 Demo video storyboard (3:00, 1080p, user's own voice, real music bed per our no-AI-audio rule)
| Time | Shot | Words (VO gist) |
|---|---|---|
| 0:00–0:12 | Drawer wall, slow push-in; one drawer opens to SOL2 | "This token died nine minutes after it graduated. Morgue knows why." |
| 0:12–0:28 | Report title, count ticking | Thousands of Solana tokens die every week; we see survival curves, never causes. Morgue is the coroner's office. |
| 0:28–1:05 | Case file CLAUDIO: minute chart, zero-buy wallets table, empty liquidity record, findings checklist with endpoint names | Mechanism, probable cause with probability, who realized profit — facts with Solscan links; data from top traders, liquidity events, minute candles |
| 1:05–1:20 | Certificate + stamp, its OG card in a real X post | Every death gets a certificate you can share or embed |
| 1:20–1:50 | Report findings 1–3, cause mix pump.fun vs DAMM v2, Lexis diagram reveal | The population view, with intervals; the surprising split |
| 1:50–2:00 | Validation: held-out confusion matrix, undetermined share | How we checked it, including where it fails |
| 2:00–2:35 | Graveyard: paste wallet → tally → select 6 → warning → Phantom signs → Solscan → "0.009 SOL returned" → burial register row | Your own graveyard, and a real burial on mainnet |
| 2:35–2:48 | Blink on dial.to; embed in a newsletter page; API response | Where it travels; who pays (wallets, tax tools, launchpads) |
| 2:48–3:00 | Back to the wall, drawers closing | "Morgue. Probable cause, on the record." + attribution |

### 11.3 Judge-proof checklist
| Criterion / lens | Proof we must be able to point at |
|---|---|
| Usefulness | Graveyard works on any wallet in < 20 s; burial returns real SOL; journalists can cite a figure with interval; pricing page names buyers |
| Coingecko data at work | 14 endpoints, each driving a visible surface; Analyst-only endpoints (liquidity_events, top_traders, holders_chart, trades/range, megafilter, wallet pnl) are the core, not decoration; "Evidence sources" register in docs; attribution beside data |
| Execution | Live URL, README run in 2 minutes without a key (public dataset), CI tests for rules, Playwright on deployed URL desktop + 390 px, every state designed |
| Solana integration | Real mainnet burn + close transactions (links in README), Token-2022 handled, burial register read from chain, Blink, SIWS corrections |
| Design and demo | Drawer wall signature, certificate, light + dark, 3:00 story above |
| Track lens: original, accurate, shareable | Cause-specific mortality nobody publishes; validation with held-out confusion matrix and CSMF accuracy; certificates, share cards, embeds, weekly obituaries |
| Disqualifiers | No leaked keys (grep in CI), no fabricated numbers (every figure regenerated by `worker/publish.ts` from stored data), not a Builder Kit recipe (no safety badge, no screener, no holdings+PnL dashboard as the product) |

### 11.4 Day-by-day plan (IST)
| Day | Milestones | Risks / exit test |
|---|---|---|
| Dec 3 | Repo + `cg()` client + cache + guard; worker stages A–B on VM; commit rules v1, codebook, seeded gold split (pre-registration) | Megafilter slice counts as in spike; token dedupe works |
| Dec 4 | Stages C–E (≈ 35k calls); TS classifier with fixture tests; dataset published to GCS | Budget ≤ 40k; beta endpoints empty rate measured |
| Dec 5 | Gold packets generated; raters start; design tokens, drawer wall prototype with real data | Wall at 60 fps with 2.6k drawers |
| Dec 6 | Case file, certificate, OG images | Certificate prints on A4 |
| Dec 7 | Graveyard scan + bury builder; mainnet dust test (user signs) incl. Token-2022 + reference key | If reference key fails, switch to 0-lamport transfer |
| Dec 8 | Report findings 1–9 computed; Lexis; docs manual | Every figure from `publish.ts` |
| Dec 9 | Validation: held-out run scored once, published; calibrated CSMF | Kappa ≥ 0.6 or the codebook is revised and stated |
| Dec 10 | Blink, register page, embeds, share cards, API v1, pricing, corrections | dial.to renders the action |
| Dec 11 | Mobile 390/375, dark, a11y, all states; Playwright prod + deployed | No horizontal scroll; focus visible |
| Dec 12 | Judge-agent loop round 1 (per criterion + domain adversary: a forensic data journalist), fixes | Domain wince list cleared |
| Dec 13 | Data refresh (new deaths to Dec 10), re-examination; video recording; README | Freeze report v1.0 |
| Dec 14 | Round 2 judges, final copy, screenshots, submission text | — |
| Dec 15 | Submit by 18:00 IST; open every link logged out | 11 h margin to 05:29 IST Dec 16 |

### 11.5 Human tasks for the user (exact amounts)
1. **GCP**: allow (or create) bucket `morgue-register` in your existing project, us-central1, public-read on the `public/` prefix; one e2-micro VM (free tier). Cost $0 within free tier.
2. **Helius** free account → one RPC API key (free plan, no card). Paste into Vercel env and the VM yourself.
3. **Demo wallet** holding real dead tokens (one of your old Solana wallets). Needs **0.01 SOL (≈ $0.73 at $72.6/SOL)** for burial fees; burying ~8 accounts returns ≈ 0.012–0.016 SOL. You sign every burial; I never touch keys.
4. **Morgue register wallet**: a fresh address funded with **0.005 SOL (≈ $0.36)** for daily memo roots (14 days × 5,000 lamports = 0.00007 SOL used). Total Solana spend ≤ **0.015 SOL (≈ $1.10)**.
5. **Second gold-set rater**: one person for ~3 hours (120 cases, codebook provided) between Dec 5 and Dec 8; you are rater A (~3 hours).
6. **Coingecko budget**: confirm Morgue may use up to **100k of the 500k** monthly calls (≈ 55k planned).
7. **Dialect/Blinks registry** application for the Action URL (free, optional).
8. **X build-in-public** posts tagging @coingecko_api and @superteam (3 posts: wall teaser Dec 6, a certificate Dec 10, the report Dec 14); record the video voiceover Dec 13 (~20 min).
9. **Legal read**: skim Coingecko API terms on displaying/reselling derived data before the pricing page goes live (I will quote the relevant clauses).

---

## 12. Riskiest assumptions (ranked)
1. **`total_buy_count = 0` means "tokens acquired without a recorded purchase"**. If Coingecko's top traders omit bonding-curve trades, zero-buy wallets may simply be curve buyers. Test day 1: 10 zero-buy wallets checked on Solscan for curve buys vs transfers; if curve buys, P is renamed "bought before graduation, sold at graduation" and the finding wording changes.
2. **Megafilter slices enumerate the population completely**, and its holder count is a usable prefilter (it is not the current count). Test: compare one day's PumpSwap slice (118) to pump.fun graduations from `launchpad_details.migrated_destination_pool_address` for the same day.
3. **Removal share from post-death composition** is valid (no hidden trades after the removal; pool balances reported correctly).
4. **Developer attribution**: `developer_address` is shared/misattributed on some tokens; D stays "possible" when shared.
5. **Beta endpoints** (top traders, holders, holders chart) are complete enough 72 h after death; measure empty rates on the cohort.
6. **Gold-set independence and size**: 60 held-out cases give wide per-cause intervals; we publish them anyway.
7. **Defamation exposure** from naming addresses with profits: facts-only wording, corrections flow, no intent.
8. **Coingecko terms** on publishing derived datasets and selling an API built on them.
9. **Token-2022 burial edge cases** (withheld fees, frozen, close authority) and the reference-key trick on token instructions.
10. **Blink unfurl on X** after Dialect's acquisition.
11. **Shared Coingecko budget** with three sibling specs.

---

## Appendix A. Spike log (Dec 2)
- Scripts: `spikes/spike_keyless.py` (GeckoTerminal public), `spikes/spike_pro.py` (Analyst: phases key, enum, autopsy, death, wallet), `spikes/enum_count*.py` (megafilter page counts), `spikes/analyze.py` (rules v0), `spikes/rules_v1.py` (rules v1). Derived outputs: `spikes/autopsy_v0.json`, `spikes/autopsy_v1.json`, `spikes/rules_v1_out.tsv`, `spikes/analyze_out.tsv`, call log `spikes/spike_pro_calls.log`.
- Raw responses in `spikes/raw/` (keyless), `spikes/raw_pro/` (Analyst, 12 MB), `spikes/raw_rpc/` — gitignore all three.
- Sample: 30 dead graduations from LaunchLens's CC BY 4.0 `memelaunch_v1` (Oct 16–Nov 30 2026) chosen by peak market cap per launchpad, EMBER (seen on the PumpSwap volume board Dec 2), and 53 dead pools from megafilter `holder_count_min=500` slices (Jul 4–5 and Nov 1–2 2026). 71 unique pools, 44 dead at token level.
- Analyst calls used by this spec: ≈ 750 (account total 826 at the end, from 72 at the start).
- v0 → v1 lessons: candle lows produce fake one-minute collapses (use closes); last trade is polluted by dust bots (use a volume threshold); pool death ≠ token death (use token totals); removal "share" needs post-death composition; wash volume needs money-in.
- Keyless notes: GeckoTerminal public returned 429 after ~4 quick calls; 2.6 s spacing plus backoff works; pools lists stop at page 10; `liquidity_events` 401 without a key.
- Solana RPC: `getMinimumBalanceForRentExemption` 165 B → 1,488,440; 170 B → 1,513,840; 182 B → 1,574,800 lamports (SIMD-0437 steps 1–2 active). `getTokenAccountsByOwner` jsonParsed works on the public endpoint for a 1,440-account wallet in two calls.
- Public-case research (sub-search): no press source prints full mints for 2026 Solana rugs; Bubblemaps Intel Desk cases 104 and 107 and Rugburn's USWR are the in-window candidates; datasets MELT/MemeTrans (CC BY-NC), SolRPDS (CC BY 4.0, ends Nov 2024), SolRugDetector (117 manually verified rugs, release unconfirmed) are background only.
