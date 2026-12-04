# Morgue API and data sources

Base URL: https://morgue-pi.vercel.app. All responses are JSON, CORS-open, CDN-cached. Every figure on the site comes from the files under `data/public/v1/`, which these endpoints serve.

## Morgue endpoints

| Path | What it returns |
|---|---|
| `GET /api/v1/cases?code=&origin=&status=&q=&sort=&limit=&cursor=` | Index rows of the register (code, status, origin, money, died-at), paged, up to 200 per page |
| `GET /api/v1/death/{mint}` | The full case file for one token: verdict, probabilities, evidence items, wallet rows with Solscan links, citation, certificate hash |
| `GET /api/v1/causes` | The cause codes with plain-language definitions and counts |
| `GET /api/v1/stats` | Headline figures, each with n and a 95% interval, and the admission funnel |
| `GET /api/v1/wallet/{address}` | A wallet's dead tokens that have a case file, with the rent that burying them returns |
| `GET /api/v1/health` | Last refresh time, cohort snapshot, rules version, Coingecko call usage |
| `GET /actions.json`, `/api/actions/bury`, `/api/actions/case/{mint}` | Solana Actions and Blinks, spec 2.4 (see SOLANA.md) |

Published files, in the repository under `data/public/v1/`: `{index,report,validation,audit,rent,calls,funnel,method,reconciliation,preregistration,devnet-test}.json`.

## Coingecko endpoints used

All calls are from the Coingecko Pro API (onchain endpoints, Solana network). Counts are every call the worker made since 2026-12-02 (retries included, site live lookups excluded), 19618 in total against a monthly ceiling of 100000. Source: `data/public/v1/calls.json`.

| Coingecko endpoint | Calls | OK | Used for |
|---|---|---|---|
| `/key` | 40 | 40 | plan and quota check |
| `/onchain/pools/megafilter` | 543 | 543 | enumerate new pools per creation day and DEX |
| `/onchain/networks/solana/tokens/multi/{mints}` | 521 | 521 | vitals (reserve, volume, holders), 30 tokens per call |
| `/onchain/networks/solana/tokens/{mint}/top_traders` | 2980 | 2940 | who made and lost money (notability screen, profit shares, zero-buy wallets) |
| `/coins/solana/market_chart` | 2 | 2 | SOL daily close for the drawdown-week test |
| `/onchain/networks/solana/pools/{pool}/ohlcv/day` | 2518 | 2505 | death test and peak |
| `/onchain/networks/solana/tokens/{mint}/info` | 2070 | 2062 | developer address, authorities, GT score |
| `/onchain/networks/solana/tokens/{mint}/holders_chart` | 2063 | 2063 | holder concentration over time |
| `/onchain/networks/solana/pools/{pool}/ohlcv/minute` | 3845 | 3830 | collapse window and speed |
| `/onchain/networks/solana/pools/{pool}/liquidity_events` | 2113 | 2113 | liquidity removals and who removed them |
| `/onchain/networks/solana/tokens/{mint}/trades/range` | 2591 | 2585 | sellers inside the collapse window |
| `/onchain/networks/solana/pools/{pool}` | 311 | 311 | pool composition and quote balance |
| `/onchain/networks/solana/tokens/{mint}/pools` | 21 | 21 | gold-set pool lookup |

Requests are spaced to at most 100 per minute, cached on disk by request, and logged to a ledger that is never published. The daily refresh calls vitals for the whole cohort (about 110 calls) and examines only newly dead tokens.

Data provided by Coingecko.
