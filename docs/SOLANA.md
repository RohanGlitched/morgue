# Solana in Morgue

Morgue reads Solana data through Coingecko (see API.md) and touches the chain in one place: **burial**, the action that burns the dead tokens in your wallet and closes their token accounts so the rent comes back to you. Everything below was run on **devnet**: burials stay on devnet by decision. No mainnet transaction has been signed by Morgue, and the server never holds a key that can move user funds.

## The burial builder

`src/core/solana.ts` (`buildBurial`) builds v0 transactions of 8 accounts each (the Action returns one, up to 8 accounts):

1. `BurnChecked` for any balance above zero (mint, decimals and owner are checked by the token program).
2. `CloseAccount`, with the destination set to the owner, so the rent goes back to the wallet that signs.
3. An SPL Memo, `morgue bury v1 cases=<case numbers> n=<count>`.
4. The Morgue register address added as a **read-only, non-signer key** on the first CloseAccount instruction, and the whole transaction is simulated before it is returned. It moves no funds. It makes every burial discoverable with one `getSignaturesForAddress` call on the register.

SPL Token and Token-2022 accounts are both handled (the program id is read from the account owner). Accounts that cannot be burned (frozen, or a close authority that is not the owner) are skipped and reported rather than failing the transaction. On mainnet the Action and `/api/bury` only offer tokens that have a Morgue case file (or that Coingecko confirms dead: under $1,000 of liquidity and under $100 of 24-hour volume); on devnet any eligible account is offered.

The browser path signs with the visitor's own wallet. The server only builds and returns the unsigned transaction.

## Devnet proof

`data/public/v1/devnet-test.json` (published and linked from the site): three throwaway test tokens (two SPL, one Token-2022, one with a zero balance) were minted to a Morgue devnet tester, then buried with the same builder the site uses. One transaction, `3yWdYn5V...zS2RW`, closed all three accounts. Lamports in the accounts were 2,276,300 and the owner's balance rose by 2,271,100 (the difference is the transaction fee). The register lists the burial. Devnet rent is not the mainnet rent. Read from `getMinimumBalanceForRentExemption` on 4 December 2026: devnet 754,475 lamports for a 165-byte SPL account (767,350 for a 170-byte Token-2022 account), mainnet-beta **1,488,440** (1,513,840). Real mainnet accounts opened earlier hold more, typically 2,039,280 (SPL) and 2,074,080 (Token-2022), because the minimum was lowered later. So the devnet proof returns about half of what a new mainnet account would, and about a third less than an older one; the rent figures Morgue shows for mainnet wallets are each account's own lamports, never an estimate from this proof. `GET /api/v1/rent` returns the live minimums.

## Pre-registration memo

The frozen rules and gold split were hashed (sha256 over the files listed in `docs/prereg-manifest.json`) and the hash was written as a devnet Memo before any gold case was scored. See `docs/PREREGISTRATION.md` and `data/public/v1/preregistration.json`. This proves the hash existed at that time. It does not prove the rules are right.

## Solana Actions and Blinks (spec 2.4)

| Piece | Where |
| --- | --- |
| `actions.json` | `/actions.json` maps `/case/*`, `/bury` and `/api/actions/**` to the action API |
| Bury card and POST | `/api/actions/bury` (GET returns the card, POST returns the unsigned transaction for `account`) |
| Case card | `/api/actions/case/{mint}` (links to the case file and the burial action for that mint) |

Every response carries `X-Action-Version: 2.4`, `X-Blockchain-Ids` (devnet genesis `solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1`, mainnet `solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp`) and permissive CORS with `Access-Control-Expose-Headers: X-Action-Version, X-Blockchain-Ids`. The cluster in use is stated in the card text.

End to end proof, `docs/actions-e2e-proof.json`: a fresh external keypair fetched the card, POSTed its account, signed the returned transaction itself and sent it to devnet. Three accounts were closed, `accountsAfter` is 0, and the balance rose by 2,271,100 lamports. Signature `5a6vrXrT...PfBJ`.

## What is not claimed

- The Blink is verified against the spec's shape on devnet. It has not been registered with a Blink client's allowlist, so wallets and X may show it as untrusted until it is.
- Mainnet burial is wired but not exercised by Morgue. Rent figures for mainnet on the site are measured from real account lamports (`data/public/v1/rent.json`), not from a burial.
