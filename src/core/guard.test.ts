import test from "node:test";
import assert from "node:assert/strict";
import { evaluateGuard, type GuardVital } from "./guard";
import { ineligible, WSOL, type TokenAccount } from "./solana";

const acct = (o: Partial<TokenAccount> = {}): TokenAccount => ({ pubkey: "A1", program: "spl", mint: "M1", owner: "OWN", lamports: 2039280, amountRaw: "100", decimals: 6, uiAmount: 100, state: "initialized", closeAuthority: null, delegate: null, withheld: null, confidential: false, ...o });
const reg = (m: string) => (m === "M1" ? { symbol: "DEAD" } : undefined);
const v = (o: Partial<GuardVital>): Map<string, GuardVital> => new Map([["M1", { priceUsd: 0, reserveUsd: 10, volume24h: 0, ...o }], ["M2", { priceUsd: 0, reserveUsd: 10, volume24h: 0, ...o }]]);

test("a dead case token worth nothing passes", () => assert.equal(evaluateGuard([acct()], v({}), reg).ok, true));
test("a case token worth $5 or more is refused, unless allowed", () => {
  assert.equal(evaluateGuard([acct()], v({ priceUsd: 0.1 }), reg).ok, false);
  assert.equal(evaluateGuard([acct()], v({ priceUsd: 0.1 }), reg, new Set(["A1"])).ok, true);
});
test("a token still trading $1,000 a day is refused even if allowed", () => assert.equal(evaluateGuard([acct()], v({ volume24h: 1500 }), reg, new Set(["A1"])).ok, false));
test("a token with no case file and no dead evidence is refused", () => {
  assert.equal(evaluateGuard([acct({ mint: "M2" })], new Map(), reg).ok, false);
  assert.equal(evaluateGuard([acct({ mint: "M2" })], v({ reserveUsd: 5000 }), reg).ok, false);
  assert.equal(evaluateGuard([acct({ mint: "M2" })], v({}), reg).ok, true);
});
test("ineligible: frozen, foreign close authority, confidential, wsol", () => {
  assert.ok(ineligible(acct({ state: "frozen" }), "OWN"));
  assert.ok(ineligible(acct({ closeAuthority: "X" }), "OWN"));
  assert.ok(ineligible(acct({ confidential: true }), "OWN"));
  assert.ok(ineligible(acct({ mint: WSOL }), "OWN"));
  assert.ok(ineligible(acct({ owner: "X" }), "OWN"));
  assert.equal(ineligible(acct(), "OWN"), null);
});

import { friendlySimError } from "./solana";
test("simulation errors become plain English, never raw JSON", () => {
  assert.match(friendlySimError({ InstructionError: [2, { Custom: 67 }] }).text, /paused it/);
  assert.match(friendlySimError({ InstructionError: [1, { Custom: 17 }] }).text, /frozen/);
  assert.match(friendlySimError("InvalidAccountForFee").text, /faucet/);
  assert.equal(friendlySimError("InvalidAccountForFee").kind, "fee");
  assert.doesNotMatch(friendlySimError({ InstructionError: [1, { Custom: 9999 }] }).text, /[{}]/);
});
