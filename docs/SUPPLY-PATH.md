# Supply path: how the supply of a dead token was acquired, read from Solana

Morgue's cause labels come from Coingecko's on-chain API. The supply path is a second, independent look: for each token it reads the Solana ledger itself (free public RPC) and reports **where the tokens came from**. It is evidence about behaviour on chain. It does not say why anyone did anything.

Files: `worker/chain-supply.ts` (runner), `data/public/v1/supply/<mint>.json` (one per token), `data/public/v1/supply/index.json` (coverage summary). Raw RPC cache: `data/private/supply-cache` (gitignored).

## Shape note for the method agent (classifier) and the UI agent (case page)

Read `data/public/v1/supply/<mint>.json`. Everything useful for a rule or a card is in `summary`; the rest is the evidence behind it. Every number can be `null`, which means **unreadable, not zero**. Show "not readable" for null, never 0.

```
summary: {
  bundleShareCreation            // share of supply bought in the creation slot of the pump.fun bonding curve (same block as launch)
  bundleShareCreationWithin3Slots// same, creation slot to +3 slots (about 1.2 s)
  bundleShareGraduation          // share bought on the curve in the 3 slots before migration to the AMM pool
  bundleShareGraduationLastTwoSlots
  bundleSharePoolOpen            // share bought from the pool in the very first slot the pool traded (all launch paths)
  outsidePoolShareOfTopProfit    // of the top wallets' realized profit, the share held by wallets whose FIRST inbound tokens were a wallet-to-wallet transfer
  outsidePoolShareOfWallets      // same, counted by wallets
  largestFunderCluster           // most top wallets first funded with SOL by the same address
  largestFunderClusterProfitUsd  // their realized profit
  developerCheck                 // "match" | "mismatch" | "unreadable": Coingecko developer_address vs the creator read from chain
  recurringShareOfTopProfit      // share of the top wallets' profit held by recurring wallets (in 10+ cases): discount these
}
```

Other keys you may want:

- `creation | graduation | poolOpen`: `{readable, slot, tx, t, sameSlot:{buyers, share, list[{owner,tokens,share,tx,slot,creator?}]}, within3Slots:{buyers, share}, txsRead, txsUnreadable, capped, reason?, source?}`. When `readable` is false, `reason` says why.
- `topWallets[]` (top 8 to 10 by realized profit): `{address, realizedUsd, noBuyRecorded, recurringCases, bot:"none"|"recurring"|"heavy", isListedDeveloper, isOnChainCreator, firstInbound:{kind, tx, t, source?, tokens, shareOfSupply, secondsAfterPoolOpen, viaProgram?, reason?}, funder:{status:"traced"|"unreadable"|"skipped", address?, tx?, sol?, t?, reason?}}`.
  `firstInbound.kind` is one of `curve_buy`, `pool_buy`, `transfer` (source = the sending wallet), `mint_or_unknown` (tokens appeared with no sender, for example the creator's own launch buy), `unreadable`.
- `outsidePool`: `{walletsChecked, readable, transfers, shareOfReadableWallets, shareOfTopRealizedProfit, tokensShareOfSupply, sources[]}`.
- `funderClusters[]`: `{funder, wallets[], size, realizedUsd, txs[]}`; `sameTransactionAcquisitions[]`: `{tx, wallets[]}` (two wallets that received their first tokens in one transaction, for example one signer buying for a paired wallet).
- `developerCheck`: `{status, listed, onChain, basis, strength:"strong"|"weak", tx}`. `strong` = the creator field of the pump.fun bonding-curve account. `weak` = the fee payer of the pool-creation transaction, used for launches with no bonding curve.
- `coverage`: `{status:"full"|"partial"|"unreadable", windowsReadable:"2/3", walletsInboundReadable:"8/8", walletsFunderTraced:"6/8", notes[]}`.
- `botFlags`: `{recurringWallets, share}`.

Suggested use. **Method agent, cause P** ("pre-held supply sold"): replace "zero buys recorded" with "acquired outside the pool". Candidate rule: `outsidePoolShareOfTopProfit >= 0.5`, or `bundleShareCreation >= 0.2`, or `largestFunderCluster >= 3` covering at least a third of the top wallets. Use `null` as "unknown", not as a counter-indication. Discount wallets with `bot != "none"` when computing early-wallet shares. For D, prefer `developerCheck.onChain` over the Coingecko address when `strength` is `strong`, and treat `mismatch` as "listed developer not confirmed".
**UI agent, "Supply path" card**: three rows (launch bundle, graduation bundle, outside the pool) each with the share and a Solscan link built as `https://solscan.io/tx/<tx>`; a funder line ("N of the top wallets were first funded by `<funder>`" linking the `txs`); the developer check as match / mismatch / not readable; and a footer from `coverage` ("read 6 of 8 wallets; the rest could not be read: <reason>"). Use behaviour words: "bought in the launch block", "received by transfer", "funded by the same address". Do not use intent words.

## What is measured, and how

| Item | Source | Method |
|---|---|---|
| Launch bundle | bonding-curve ledger | pump.fun launches only. The curve PDA is derived from `["bonding-curve", mint]` under the pump program. `getSignaturesForAddress` pages to the oldest transaction; the creation slot is that transaction's slot. Every transaction in that slot (and up to +3 slots) is read; an owner counts as a buyer when its balance of the mint rose and the tokens came from the curve or a non-signing vault. Share = tokens / current mint supply. |
| Graduation bundle | bonding-curve ledger | The migration transaction is found by its log line among the newest curve transactions; buyers in the three slots up to it are summed the same way. |
| Pool-open bundle | pool address ledger | The first slot in which the pool has a transaction; buyers in that slot, and in +3 slots. For pools with more than 4,000 transactions the oldest end is not reachable by RPC paging, so Coingecko `trades/range` (first 4 minutes after pool birth, `kind=buy`, grouped by block) is used and labelled `source`. |
| First inbound transfer | wallet's associated token account | The standard token account (token program read from the mint's owner) is derived and its oldest transactions read. The first transaction in which the wallet's balance rose gives the kind: the sender is the curve or pool (`curve_buy`, `pool_buy`), a non-signing vault (`pool_buy`), or a signing wallet (`transfer`, source recorded). If the sender cannot be seen, `mint_or_unknown`. |
| Funder | wallet's own ledger | Oldest transactions of the wallet; the first system transfer (or balance rise) of SOL into it. Wallets are clustered by funder address. |
| Developer check | bonding-curve account / creation tx | Bonding-curve account data, bytes 49 to 81 (creator). If the account cannot be read, the creation transaction's fee payer. Non-pump launches use the pool-creation transaction's fee payer and are marked `weak`. |
| Recurring wallets | the published 1,921 case files | A wallet in the top-wallet list of 10 or more cases is `recurring`; 100 or more is `heavy` (funding is not traced for heavy ones). |

## Endpoints, limits, honesty

- `https://api.mainnet-beta.solana.com` serves full history in practice (checked on May 2026 mints); `https://solana-rpc.publicnode.com` is pruned to about 2.5 days (its `getFirstAvailableBlock` is read at start). Old-history reads therefore go to mainnet-beta; current-state reads (`getAccountInfo` for the mint and curve) alternate between both. Calls are rate-limited (about 3 per second, widened on 429) with exponential backoff. Nothing is ever signed or sent.
- A transaction the node does not return is recorded as `unreadable` with the node's own message. Nothing is guessed. Version-1 transactions need `maxSupportedTransactionVersion: 1`; this was a defect in the first run and is fixed.
- Coingecko is used only as a fallback for the pool-open window; the call counter (limit 3,000) is in `data/private/supply-cache/cg-calls.txt`.
- Coverage is the top 8 to 10 wallets by realized profit per token (the Coingecko top-trader list is 50 long and profit-ranked), not every holder. A wallet that held the token in a non-standard token account shows as unreadable. A wallet with more than 2,000 transactions is not traced for funding.
- "Outside the pool" says how the first tokens reached a wallet. A transfer can be an exchange withdrawal, a wallet migration, a gift or a distribution; the data cannot tell which.
- Shares use the current supply. If tokens were burned since launch, shares are slightly overstated.
- Funders shared by many tokens may be hubs (exchanges, relayers): see `sharedFunders` in the index before reading a cluster as one operator.
- The run is a time-boxed sample: the audit sample, the featured and named cases first, then newest deaths first. `index.json` states exactly how many of the 1,921 are covered.

## Re-running

```
npx tsx worker/chain-supply.ts --deadline-min=120 --k=8      # resumes from the cache and from existing outputs
npx tsx worker/chain-supply.ts --mint=<mint> --force
npx tsx worker/chain-supply.ts --index-only
```

## Results

See the end of this file, filled from `index.json` after the run.
