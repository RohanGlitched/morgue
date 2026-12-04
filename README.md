# Morgue

**How Solana memecoins die, and who was paid when they did.**

Morgue examines every notable dead token in a fixed window of Solana memecoin launches, records a cause of death for each from onchain evidence, and publishes the cause mix with confidence intervals. Every death gets a case file, a printable death certificate and a drawer in the wall. Anyone can scan a wallet for the dead tokens in it and bury them: burn the dust, close the accounts and get the rent back.

Built for the Long Tail hackathon (Analytics, Data and Media track).

## What it does

- **The report.** Cause fractions for the cohort (liquidity withdrawn, pre-held supply sold, developer selling, early buyers exiting, stampede, faded, undetermined), each with a 95% bootstrap interval, then cuts by origin, speed, hour, week, repeat developer addresses and what was left behind.
- **The drawer wall.** One drawer per dead token. Open one to read the toe tag, the verdict and the evidence.
- **Case files and certificates.** Vital signs, a findings checklist with every indicator and its source, who profited, the liquidity record, provenance and a correction route. The certificate carries a SHA-256 hash of its fields.
- **Your graveyard.** Paste any Solana address (read-only) to see its dead tokens, the money put in and taken out, and the rent locked in their accounts.
- **Burial.** Burn and close dead token accounts in batches of eight, from your own wallet. Burials run on devnet only for now; mainnet graveyards are read-only until the flow is reviewed.
- **The coroner's manual.** The method, every cause and indicator, the probability table, the validation plan, the endpoint register and the limits.

Morgue reports mechanisms, never intent. It does not name or accuse anyone.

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
| `/onchain/wallets/{address}/pnl` | Your graveyard: what a wallet put in and took out |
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
