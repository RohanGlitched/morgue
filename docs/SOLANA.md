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

`data/public/v1/devnet-test.json` (published and linked from the site): three throwaway test tokens (two SPL, one Token-2022, one with a zero balance) were minted to a Morgue devnet tester, then buried with the same builder the site uses. One transaction, `3yWdYn5V...zS2RW`, closed all three accounts. Lamports in the accounts were 2,276,300 and the owner's balance rose by 2,271,100 (the difference is the transaction fee). The register lists the burial. Devnet rent is not the mainnet rent. Read from `getMinimumBalanceForRentExemption` on 4 December 2026: devnet 754,475 lamports for a 165-byte SPL account (767,350 for a 170-byte Token-2022 account), mainnet-beta **1,488,440** (1,513,840). Real mainnet accounts opened earlier hold more, typically 2,039,280 (SPL) and 2,074,080 (Token-2022), because the minimum was lowered later. So the devnet proof returns about half of what a new mainnet account would, and about 37% of what an older one holds; the rent figures Morgue shows for mainnet wallets are each account's own lamports, never an estimate from this proof. `GET /api/v1/rent` returns the live minimums.

## Pre-registration memo

The frozen rules and gold split were hashed (sha256 over the files listed in `docs/prereg-manifest.json`) and the hash was written as a devnet Memo before any gold case was scored. See `docs/PREREGISTRATION.md` and `data/public/v1/preregistration.json`. The memo's block time is 2026-12-03T20:26:30Z (`docs/PREREGISTRATION.md` says 4 December, which is wrong and cannot be edited without breaking the anchored hash; see `docs/PREREGISTRATION-ERRATUM.md`). This proves the hash existed at that time. It does not prove the rules are right.

## Solana Actions and Blinks (spec 2.4)

| Piece | Where |
| --- | --- |
| `actions.json` | `/actions.json` maps `/case/*`, `/bury` and `/api/actions/**` to the action API |
| Bury card and POST | `/api/actions/bury` (GET returns the card, POST returns the unsigned transaction for `account`) |
| Case card | `/api/actions/case/{mint}` (links to the case file and the burial action for that mint) |

Every response carries `X-Action-Version: 2.4`, `X-Blockchain-Ids` (devnet genesis `solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1`, mainnet `solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp`) and permissive CORS with `Access-Control-Expose-Headers: X-Action-Version, X-Blockchain-Ids`. The cluster in use is stated in the card text.

End to end proof, `docs/actions-e2e-proof.json`: a fresh external keypair fetched the card, POSTed its account, signed the returned transaction itself and sent it to devnet. Three accounts were closed, `accountsAfter` is 0, and the balance rose by 2,271,100 lamports. Signature `63SggxmW...gNv7oE` (plus a second, site-flow burial `2oTMnGdv...81aaQ`, with the relay abuse tests, in the same file).

## Transaction safety

- **Decoded before signing.** `src/core/burialDecode.ts` decodes every transaction the server returns, in the browser, before the wallet is asked to sign. It must contain only ComputeBudget limit and price (priority fee capped), BurnChecked and CloseAccount on the Token or Token-2022 programs with the signer as authority and every close sending the rent to the signer, an optional Token-2022 fee harvest, and one Morgue memo. No lookup tables, one signature, nothing else. The confirm screen shows that decoded list, not server text, and refuses to open otherwise.
- **Receipt-gated relay.** `PUT /api/bury` sends a signed transaction only if it passes the same decoder and carries an HMAC receipt the server issued for those exact message bytes when it built them. The blockhash expires in about 90 seconds, so receipts are short-lived. Arbitrary transfers and memos are refused (unit tests in `src/core/burialDecode.test.ts`).
- **Verified register.** `/register` lists a signature only after fetching the finalized transaction and running the decoder on it. SOL returned is the pre-balance of the closed accounts. Copying the register key into another transaction does not make it a burial.
- **One guard for every path.** `src/core/guard.ts` (pure, unit-tested) and `src/server/guard.ts` are called by `/api/bury` and by the Blink (`/api/actions/*`) before anything is built. On the Blink, refused accounts are left out and said so; if none are left it refuses. The Blink has no Morgue client to decode the transaction, so there the wallet's own preview is the only check, as with every Blink.
- **Blink parameters.** The bury Action takes `order` (most or least rent first, default most) and an optional `mint`, so with more than 8 eligible accounts the 8 chosen are not just wallet order.
- **Value guard.** `/api/scan` prices every mint with a balance, case tokens included (Coingecko `tokens/multi`). `/api/bury` re-checks on mainnet: refuses accounts worth $5 or more unless explicitly allowed, tokens with $1,000 or more of 24-hour volume, and tokens that are neither in the register nor confirmed dead; if Coingecko cannot be reached it refuses. A case token with no market price is treated as worth $0 and the scan row says so (`valueSource: "no-market"`).
- **Blink.** On devnet the case card says it is a devnet demonstration of practice tokens and links to the case file; it never claims to bury the real token. On mainnet the same endpoint buries exactly the signer's account of that mint.
- **RPC.** Reads alternate between api.mainnet-beta.solana.com and solana-rpc.publicnode.com with retries and backoff, a per-attempt timeout and a 40-second budget. Morgue uses free public endpoints only.
- **Headers.** CSP (`connect-src 'self'`, `frame-ancestors 'none'`), `nosniff`, `X-Frame-Options`, Referrer-Policy and Permissions-Policy on every response (`next.config.ts`).

## What is not claimed

- The Blink is verified against the spec's shape on devnet. It has not been registered with a Blink client's allowlist, so wallets and X may show it as untrusted until it is.
- Mainnet burial is wired but not exercised by Morgue. Rent figures for mainnet on the site are measured from real account lamports (`data/public/v1/rent.json`), not from a burial.
