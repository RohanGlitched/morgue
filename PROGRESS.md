# Morgue progress

Updated 2 Dec 2026, end of phase 1.

## Done (phase 1)

- **App scaffold.** Next.js 15 App Router, TypeScript 5.9, plain CSS tokens (SPEC §8 system), Public Sans + Courier Prime via `next/font`. Dev port 3102.
- **Core (`src/core/`).** Coingecko Pro client (gate ≤100 rpm, 4 in flight, retry with backoff on 429/5xx/network honouring Retry-After, request-keyed disk cache, call ledger, hard call cap), storage interface (local now, GCS adapter stub), causes and conditions, classifier v1 (features + 12 indicators + naive-Bayes posterior), report statistics (CSMF with seeded bootstrap), certificate hash, Solana scan and burial builder.
- **Worker (`worker/`).** `run.ts` stages A–E (megafilter enumeration → vitals → top traders → day candles and death test → evidence), `classify.ts`, `publish.ts`, `gold.ts`, `ai-rater.ts`, `agreement.ts`.
- **Cohort run.** See "Data" below.
- **Site.** Report home (long, 8 findings, methods, funnel, limits, cite, register teaser, rich footer); drawer wall (signature, `/drawers` with arrange/filter/search/URL sync, Esc and focus return, mobile bottom sheet); case file (7 sheets); certificate (print to A4, QR, OG image); your graveyard (mainnet read-only scan, devnet burial flow end to end in the UI); burial register (read from chain); coroner's manual (8 sections); pricing; `/api/v1/death/{mint}`; `/api/scan`; `/api/bury`.
- **Validation kit.** `gold/codebook.md`, `worker/gold.ts` (seeded stratified draw, packets that import no classifier code, `split.json` + `key.json`), labelling desk at `/label` (localStorage, CSV export per rater), blind AI rater (`worker/ai-rater.ts`, not run; `--dry-run` prints token counts for a cost estimate), `worker/agreement.ts` (kappa, per-cause sensitivity/PPV, CSMF accuracy, misses first).
- **Tests.** `npm test`: 10 classifier/statistics fixtures pass.

## Data

Preliminary cohort, snapshot 2 Dec 2026 09:26 UTC, rules v1.0. Pools born 16 May to 15 Nov 2026, one creation day in seven (27 days), PumpSwap + Meteora DAMM v2, up to 5 megafilter pages per day and DEX, holder floor 300.

Funnel: 912 pools enumerated → 633 admitted (275 not SOL/USDC/USDT quote, 4 base was SOL/stable/major) → 610 tokens → 476 with reserve under $5k → 381 with money in ≥ $25k → 361 dead → 354 admitted (7 never reached 100 holders), 20 still alive. 0 held (died under 72 h ago).

Verdicts (n = 354): F 144, S 117, W1 44, E 27, P 4, D 2, W2 1, U 15 (335 probable, 4 possible, 15 undetermined).

Cause fractions, 95% bootstrap intervals (2,000 resamples, seeded):

| Cause | Share |
|---|---|
| F faded | 41.2% (36.6–46.0) |
| S stampede | 32.0% (27.4–36.6) |
| W1 liquidity pulled by developer / first provider | 12.7% (9.4–16.1) |
| E early buyers exited | 5.9% (4.3–7.6) |
| P pre-held supply sold | 2.0% (1.1–3.2) |
| D developer selling | 1.1% (0.7–1.8) |
| W2 liquidity pulled by another wallet | 0.8% (0.5–1.3) |
| U undetermined | 4.2% (2.3–6.5) |

By origin (withdrawn liquidity W1+W2): pump.fun graduates n = 240: 1.8% (S 44%, F 44%); manual PumpSwap pools n = 98: 42.2%; DAMM v2 launchpad n = 11: 9.6%; other DAMM v2 n = 5: 21.3%. The SPEC's spike expectation (withdrawal near zero for pump.fun graduates, dominant elsewhere) holds on manual PumpSwap pools; the DAMM groups are too small to say.

Money (50 most profitable wallets per token, as Coingecko ranks them): $92.7M in, $44.5M realized profit. $144 out per $100 in (132–159). **54.3% of money in came from round-trip wallets** (20+ buys and 20+ sells, totals within 3%: volume bots); excluding them, $196 out per $100 (181–215). In 56 deaths round-trip wallets supplied over half of money in. Wallets with no recorded buy took 23.8% of realized profit (19.4–28.8); early buyers (avg buy under a tenth of peak) 16.1% (12.7–19.7); the developer address 1.1% (0.5–2.1).

Speed: mechanisms rapid 138, slow 167, drained 45, sudden 4. Of 131 pump.fun graduates that fell 90% within a day, median 531 min after graduation (IQR 222–1,371); 0 within 10 min, 7 within the hour.

Hour of death: 161 deaths timed to the minute; no hour stands out at this sample size.

Repeat developer addresses: 1 address on 4 deaths. Left behind: 372,772 holder accounts still open at death, about 689 SOL of rent (estimate: holders × typical account rent). Dust: 244 of 354 show a recorded trade more than 14 days after their last real trading day (bots).

## Coingecko usage

- Morgue ledger (`data/private/ledger.jsonl`): **3,102 calls** this session: 78 in the smoke run, 3,024 in the preliminary cohort run (75 cache hits, 36 HTTP 500 and 4 HTTP 408 after retries; those items were skipped and logged). Peak rate stayed under the 100 rpm gate.
- Account counter after the run: 4,279 of 500,000 monthly calls used (the key is shared by four products; it read 827 at the start of this session).
- The site's own calls (wallet scan tests, tokens/multi, wallet pnl) go through the in-memory web client and are not in the ledger; a few dozen this session.
- Full cohort estimate for phase 2: every creation day ≈ 7× this run ≈ 21,000 calls, plus re-checks; stays under the 40k session ceiling.

## Decisions and deviations from SPEC

- **One app, not `apps/web` + `packages/core`.** Shared code lives in `src/core/` (no `server-only`), imported by both `worker/` (tsx) and the site. Simpler build; same separation.
- **Drawer door opens to −78°, not −100°.** At −100° the door went edge-on and vanished in screenshots; −78° with a shadow reads as an open door.
- **Cause palette re-stepped** so it passes the dataviz validator (lightness band, chroma floor, CVD separation, normal-vision floor) in light and dark. Values in `globals.css`.
- **Quote assets restricted to SOL, USDC, USDT.** Pools quoted in other tokens are skipped at enumeration.
- **Primary pool = the earliest enumerated pool** for the token.
- **Preliminary sampling.** One creation day in seven, up to 5 megafilter pages per day and DEX, `holder_count_min=300`. The full cohort walks every day (phase 2).
- **Devnet airdrop blocked.** `requestAirdrop` on api.devnet.solana.com returned 410 "faucet closed"; Ankr needs a key. Instead the builder was checked with a read-only mainnet simulation on a public wallet: 8 accounts (4 SPL + 4 Token-2022) + register key + memo = 1,088 bytes, 22 keys, 19 instructions, simulation ok, 0.01207008 SOL would return. Nothing was signed. Full devnet send is scripted (`scripts/devnet-bury-test.ts`) and waits on a funded key.
- **Finding 2 wording is conditional** on the data: the "liquidity is locked at migration" sentence appears only when pump.fun graduates' withdrawal share is under 5% and below the other origins.
- **Daily-candle deaths are timed at the end of that UTC day** and clamped to the pool's creation time; before this fix 58 deaths were dated before birth.
- **Hour-of-death finding uses minute-timed deaths only** (n = 161); daily-timed deaths always read 00:00.
- **Top traders are ranked by realized profit** (checked: all 361 lists descend), so every money figure says "50 most profitable wallets" and the report states it shows the winners' side.
- **Slurs in tickers and names are withheld** to their first letter (`src/core/display.ts`), in case files, index, gold packets and the live scan. Wallet addresses are untouched.
- **Gold split.** 100 drawn cases split 50/50; up to 20 public cases are added alternately so the split ends 60/60 as SPEC §3.6 says.

## Open questions and human tasks

1. **Fund the devnet tester** `AbXKGHC3wmCUdiyqz2ax6EcCpr29M6N32HbEzEboAY5S` with 0.1–1 devnet SOL at faucet.solana.com (needs a GitHub login), then run `npx tsx scripts/devnet-bury-test.ts`. It creates SPL and Token-2022 accounts, buries them through the same builder and writes `data/public/v1/devnet-test.json`.
2. **Second rater** for the gold set (rater B) and a time to label (about 2–3 hours for 100 packets).
3. **AI rater model and cost OK.** Run `npm run worker:ai-rater -- --dry-run` for the token count first.
4. **GCS bucket** (keyless WIF, like Routed/Exhibit/Tagout) for the published dataset in production.
5. **Optional Helius key** for faster wallet scans than the public RPC.
6. **Public cases** for the gold set: resolve the mints by hand (codebook lists candidates).

## Phase 2

- Full cohort: every creation day, all megafilter pages; budget about 21,000 calls.
- Run the gold kit, label, score the held-out set once, publish misses first; then show calibrated fractions.
- GCS storage adapter and a scheduled refresh; deploy (needs the user's OK).
- README cover image; video; judge-agent loop.
- **Rules v1.1:** drop round-trip wallets from money in and the notability test (they are 54% of money in and dominate the drawer wall's ranking: many manual PumpSwap copycats such as CUM, Jimothy, Tate); re-run admission (no new calls needed, evidence is cached).
- Review E calls on slow deaths (E fires from early-buyer share alone; some slow fades get E).
- Mobile drawer cards truncate the death date; use a short date format.
- Mainnet burial only after a security review and the user's OK.

## How to run

```
npm ci
npm run worker:run -- --every=7 --pages=5     # MORGUE_CALL_CAP caps calls
npm run worker:classify
npm run worker:publish
npm run worker:gold
npm run dev                                   # http://localhost:3102 (stop it before npm run build)
npm test
npx tsx scripts/shots.ts http://localhost:3102 home,drawers --open-drawer
```

## UI → Data (requests from the flows engineer, 4 Dec)

- Case JSON: `rules` (version string), `endpoints[]` (Coingecko endpoint paths used), `evidence[]` ({label, tx?, wallet?, t, note}) including tx signatures for the collapse-window sells, `lastTradeTx`, per-wallet `noBuyRecorded` and `explorer`.
- Index entries: stable fields caseNo, mint, symbol, code, status, p (say if null), origin, bornAt, diedAt, profit, moneyIn.
- `data/public/v1/devnet-test.json` ({owner, cluster, accounts[{pubkey, mint, program, lamports}], note}) for the judge demo wallet, plus how the demo wallet signs (embedded devnet-only throwaway key?).
- Final /api/v1 paths (cases list, death/{mint}, wallet/{address}), rate limits, and a Solana Actions endpoint (/api/actions/bury, /actions.json) if planned.

## UI: design system ready (UI lead, 4 Dec)

Committed fc73b64 / e4e20d2. Tokens `src/app/tokens.css`, components `src/ui/*` (import from `@/ui`), styles `src/ui/ui.css`, UI cause grouping `src/ui/causes.ts`, formatters `src/ui/fmt.ts`. Layout mounts Nav + Footer. UI lead owns: home, /report, /method, /validation, layout, src/ui. Pages show a labelled "Pending" state where a backend field is missing.

## UI → Data (UI lead, 4 Dec)

- `validation.json`: gold set size, train/held-out split, per-cause sensitivity and PPV with CIs, confusion matrix, kappa, CSMF accuracy, misses list (id, symbol, rater label, rules label), post-miss change log.
- `method.json` (or in report.json): rules version, indicator list with thresholds, pre-registration memo hash and devnet tx signature.
- `reconciliation.json`: comparison against live trackers that start Dec 1.
- report.json: time-to-death histogram per cause; SOL weekly series (weekly[].sol exists).

## UI flows (flows engineer, 4 Dec)

Done and committed: `/case/[mint]` record sheet (cause with probability, mechanism, conditions, born/peak/collapse minute/last breath/last recorded trade "may be a bot", price line with collapse marked, profit taken with Solscan links and "No purchase recorded by Coingecko", evidence + tx links + rules version + endpoints, Copy citation text/Markdown/BibTeX, Dispute this record, OG image per case, static params for every case, ISR 1 h, real 404 page), `/certificate/[mint]` and `/graveyard` redirect, `/cases` (search, cause, origin, month, profit, sort; table on desktop, cards on mobile; URL synced), `/lookup` (mint, wallet, case number or ticker; works without JS) with `<Lookup/>` for the home hero, `/wallet` (scan, per-account real lamports, nothing preselected, devnet burial through /api/bury, mainnet read only with the label "Mainnet burial opens after the security review", Blink link, devnet demo wallet via `/api/demo`), `/api` developer docs.

Devnet demo wallet: `/api/demo` funds a browser-made throwaway wallet from a devnet funder key (env `MORGUE_DEVNET_FUNDER`, JSON byte array; locally falls back to `~/.long-tail/morgue/devnet-tester.json`). 4 demo wallets per IP per hour; refuses below 0.04 SOL. Each demo costs about 0.008 devnet SOL. Fixed bug: `/api/bury` PUT looked for the old memo program address and rejected every burial.
