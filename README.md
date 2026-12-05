# Morgue

**Live: https://morgue-pi.vercel.app** · **Demo video (2:53): https://youtu.be/V1IA3Tb5kK4**

![Morgue home page](docs/cover.png)

**How Solana memecoins collapse, and who was paid when they did.** A cause-of-death study of about 1,900 notable Solana memecoins (the count grows with each daily refresh until 13 Dec; the live report has today's) (PumpSwap and Meteora DAMM v2 pools created 16 May to 15 Nov 2026), each with a case file, a probable cause, who took the profit, and a wallet check that shows the rent locked in dead token accounts.

Built for the Long Tail hackathon (Analytics, Data and Media track), on Coingecko's onchain API.

## Judges: 90 seconds

1. **Home** (10 s). The headline is the finding: most collapses are fast, and most fast collapses are a stampede of sellers, not a pulled pool. Hover a dot in the chart for its case.
2. **Report** (30 s), `/report`. Cause shares with intervals three ways, lifelines (time from birth to collapse per cause), who took the profit, and the limits.
3. **Validation** (30 s), `/validation`. Misses first. The death test flags 36 of 60 near-miss tokens; the blind audit was done by three AI agents and is labelled that way.
4. **A case file** (10 s), for example `/case/11mwXYNHsK5orsvHokxsYgRbpo145k6SbXTYYkYpump`, with the supply path card. Then `/wallet` with any Solana address.

**It runs without a key.** The site reads the committed dataset in `data/public/v1`, so `npm install && npm run dev` works with no API key. The Coingecko key is only needed to re-run the worker or to price unknown tokens in a live wallet scan.

## What it does

- **The report.** Cause shares for the cohort (liquidity pulled, pre-held supply sold, developer selling, early buyers, stampede pattern, faded pattern, undetermined), each with a 95% interval, then cuts by origin, speed, hour, week and what was left behind.
- **Case files.** Vital signs, a checklist of every indicator with its source, who profited, the liquidity record, a supply path card, provenance and a correction route.
- **Validation.** Cited public cases, alive and near-miss controls, and a blind audit, with the misses published first.
- **Wallet check.** Paste any Solana address (read only) to see which token accounts are dead, how each died where we have a case, and the rent that closing them returns.
- **Closing accounts.** Burn and close dead token accounts in batches of eight from your own wallet. Burials run on Solana devnet with practice tokens; your mainnet wallet is only read, never signed.
- **Method.** Every threshold, indicator and limit.

Morgue reports mechanisms, never intent. It does not name or accuse anyone.

## Screens

| Report | Validation | A case file |
|---|---|---|
| ![Report: causes of death with intervals](docs/screens/report.png) | ![Validation: where the verdicts are wrong](docs/screens/validation.png) | ![Case file with the most likely cause and timeline](docs/screens/case.png) |

## How the Coingecko API is used

Everything about a token's life and death comes from Coingecko's onchain (GeckoTerminal) endpoints on the Pro API, called only from server code. A gate keeps the worker at or under 100 requests a minute with four in flight, retries 429 and 5xx with backoff, caches every response by request, and writes every call to a ledger.

| Endpoint | Used for |
|---|---|
| `/onchain/pools/megafilter` | Enumerating the cohort: PumpSwap and Meteora DAMM v2 pools by creation day, with a holder floor |
| `/onchain/networks/solana/tokens/multi/{mints}` | Current reserve and price for up to 30 tokens per call (the first death screen) |
| `/onchain/networks/solana/tokens/{mint}/top_traders` | Money in and out, realized profit, wallets with no recorded buys, early buyers |
| `/onchain/networks/solana/pools/{pool}/ohlcv/day` and `/minute` | Peak, collapse, time to a 90% fall, last breath |
| `/onchain/networks/solana/tokens/{mint}/info` | Developer address and holding, launchpad graduation record, authorities |
| `/onchain/networks/solana/tokens/{mint}/holders_chart` | Holders at the peak and at death |
| `/onchain/networks/solana/pools/{pool}/liquidity_events` | Liquidity added and removed, by whom, and how much was left |
| `/onchain/networks/solana/pools/{pool}` | Pool composition, to size a removal against what remained |
| `/onchain/networks/solana/tokens/{mint}/trades/range` | Sells in the collapse window: how many wallets, and who sold most |
| `/onchain/wallets/{address}/pnl` | Wallet check: what a wallet put in and took out |
| `/coins/solana/market_chart` | SOL price, for the weekly deaths-against-SOL chart |

Data provided by [Coingecko](https://www.coingecko.com/en/api). On-chain data provided by [GeckoTerminal](https://www.geckoterminal.com).

## How Solana is used

- **Reads (mainnet).** `getTokenAccountsByOwner` for both token programs to list a wallet's token accounts, balances and rent.
- **Burial.** A burial is a v0 transaction with `BurnChecked` and `CloseAccount` for up to eight accounts, a compute-unit limit and priority fee, and a memo `morgue bury v1 …`. Morgue's register address is attached as a read-only key, so every burial can be found with `getSignaturesForAddress` and the burial register page needs no database. Each transaction is simulated before the wallet is asked to sign. Morgue takes no fee.
- **Wallets.** Any Wallet Standard wallet through `solana:signTransaction`.

## Run it

```
npm ci
cp .env.example .env.local      # fill in COINGECKO_API_KEY
npm run worker:run -- --run=full --every=1 --pages=10   # full cohort, resumable (about 20,000 calls)
npm run worker:classify
npm run worker:publish
npm run dev                     # http://localhost:3102
```

Daily refresh: `npx tsx worker/refresh.ts` (the worker VM runs it at 02:00 UTC and enforces the 72 h hold; it stops admitting after 13 Dec 2026). Docs: `docs/API.md`, `docs/SOLANA.md`, `docs/VALIDATION.md`, `docs/PREREGISTRATION.md`, `docs/RULES-V1.1.md`.

Other scripts: `npm test` (classifier fixtures), `npm run worker:gold` (validation packets), `npm run worker:agreement`, `npx tsx scripts/devnet-bury-test.ts` (needs a funded devnet key).

## Layout

- `src/core/` shared logic: Coingecko client, storage, causes, classifier rules, report statistics, Solana transaction builder
- `worker/` the cohort pipeline and validation scripts
- `src/app/` the site (Next.js App Router)
- `data/public/v1/` the published dataset (cases, index, report)
- `gold/` the validation codebook, seeded split and labels
