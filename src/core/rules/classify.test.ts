import { test } from "node:test";
import assert from "node:assert/strict";
import { allowed, classify } from "./classify";
import { findCollapse, isRoundTrip } from "./features";
import { csmf } from "../report";
import { certificateHash } from "../certificate";
import type { Candle, Features } from "../types";

const base: Features = {
  dead: true, deadReason: "fixture", peakDayVolume: 1e6, volumeThreshold: 1e4, lastBreathAt: 1, recent14Volume: 0,
  peakClose: 1, peakAt: 1, collapseAt: 2, t90Min: 5000, mechanism: "slow", timeOfDeathAt: 2, timeOfDeathBasis: "fixture",
  moneyIn: 1e5, moneyOut: 5e4, profitTaken: 5e4, lossTaken: 5e4, traderCount: 50, roundTripWallets: 0, roundTripIn: 0,
  zeroBuyShare: 0.05, zeroBuyCount: 1, earlyShare: 0.1, devShare: 0, topProfitShare: 0.08, devWindowSellShare: 0,
  windowSellers: 5, topWindowSellerShare: 0.1, windowSellUsd: 5000,
  removals: 0, removedUsd: 0, removalShare: null, removerRole: null, remover: null, largestRemovalAt: null, priceFrozenAfterRemoval: null, removalAtOrBeforeCollapse: null, removalShareBefore: null, removerSoldWithin60s: null, removerNetWithdrawer: null, removalSizeOk: null, peakLiquidityUsd: null, repooled: false, peakAfterDeath: false,
  minutesAfterGraduation: null, sol7d: null, holdersPeak: 500, holdersAtDeath: 400, ageAtDeathHours: 400,
  origin: "pumpswap-manual", conditions: [], excluded: null, pending: false, missing: [],
};

test("faded: slow fall, profit spread out", () => {
  const v = classify(base);
  assert.equal(v.top, "F");
  assert.equal(v.status, "probable");
});

test("liquidity withdrawn by the developer, price frozen", () => {
  const v = classify({ ...base, t90Min: 2, removals: 1, removedUsd: 40000, removalShare: 0.95, removalShareBefore: 0.95, removerRole: "developer", priceFrozenAfterRemoval: true, topProfitShare: 0.4, removalAtOrBeforeCollapse: true, removerNetWithdrawer: true, removalSizeOk: true });
  assert.equal(v.code, "W1");
  assert.equal(v.status, "probable");
});

test("stampede: many sellers, no one dominant", () => {
  const v = classify({ ...base, mechanism: "rapid", t90Min: 300, windowSellers: 60, topWindowSellerShare: 0.04 });
  assert.equal(v.code, "S");
});

test("pre-held supply: zero-buy wallets take the profit", () => {
  const v = classify({ ...base, mechanism: "sudden", t90Min: 4, zeroBuyShare: 0.8, zeroBuyCount: 4, topProfitShare: 0.5, topWindowSellerShare: 0.4, minutesAfterGraduation: 20 });
  assert.equal(v.code, "P");
});

test("missing defining evidence gives undetermined", () => {
  const v = classify({ ...base, traderCount: 0, zeroBuyShare: null, earlyShare: null, devShare: null, topProfitShare: null });
  assert.equal(v.code, "U");
  assert.equal(v.status, "undetermined");
});

test("shared developer address downgrades a developer call", () => {
  const d = { ...base, mechanism: "rapid" as const, t90Min: 30, devShare: 0.6, devWindowSellShare: 0.7, topProfitShare: 0.6, topWindowSellerShare: 0.7 };
  const v1 = classify(d);
  const v2 = classify({ ...d, conditions: ["X5"] });
  assert.equal(v1.top, "D");
  if (v1.status === "probable") assert.equal(v2.status, "possible");
});

const c = (close: number, i: number): Candle => [i * 86400, close, close, close, close, 1000];

test("collapse found when price stays below 30% of peak", () => {
  const r = findCollapse([1, 5, 10, 4, 0.8, 0.5, 0.6].map(c));
  assert.deepEqual(r, { peakIdx: 2, idx: 4 });
});

test("no collapse when price recovers above 30% of peak", () => {
  assert.equal(findCollapse([1, 10, 0.5, 4, 5].map(c)), null);
});

test("cause fractions sum to one", () => {
  const cases = [classify(base), classify({ ...base, mechanism: "rapid", windowSellers: 60, t90Min: 300 }), classify({ ...base, traderCount: 0 })].map((verdict) => ({ verdict }));
  const r = csmf(cases as any, 200);
  const sum = Object.values(r).reduce((a, x) => a + x.value, 0);
  assert.ok(Math.abs(sum - 1) < 1e-9, `sum ${sum}`);
});

test("certificate hash ignores key order", () => {
  assert.equal(certificateHash({ a: 1, b: [2, 3] }), certificateHash({ b: [2, 3], a: 1 }));
});

test("v1.1: early-wallet and pre-held calls need a fall within a day", () => {
  const slow = classify({ ...base, mechanism: "slow", t90Min: 5000, earlyShare: 0.99, zeroBuyShare: 0.9 });
  assert.notEqual(slow.top, "E");
  assert.notEqual(slow.top, "P");
  assert.equal(allowed("E", "slow"), false);
  assert.equal(allowed("F", "rapid"), false);
  assert.equal(allowed("W1", "slow"), true);
});

test("v1.1: round-trip wallets are recognised", () => {
  assert.equal(isRoundTrip({ buyCount: 30, sellCount: 31, buyUsd: 10000, sellUsd: 10100 }), true);
  assert.equal(isRoundTrip({ buyCount: 30, sellCount: 31, buyUsd: 10000, sellUsd: 15000 }), false);
  assert.equal(isRoundTrip({ buyCount: 3, sellCount: 3, buyUsd: 10000, sellUsd: 10000 }), false);
});

test("v1.1: a peak on a dust-volume day is ignored when a real-volume day exists", () => {
  const dust: Candle = [0, 100, 100, 100, 100, 1];
  const real = [1, 2, 3, 0.2, 0.1].map((x, i): Candle => [(i + 1) * 86400, x, x, x, x, 1000]);
  const r = findCollapse([dust, ...real], (x) => x[5] >= 100);
  assert.deepEqual(r, { peakIdx: 3, idx: 4 });
});

test("v1.2 W gate: a removal with no 90% fall found passes on size when it took half the pool just before", () => {
  const v = classify({ ...base, mechanism: "slow", t90Min: null, collapseAt: null, removals: 1, removedUsd: 24000, removalShare: null, removalShareBefore: 1, removerRole: "developer", priceFrozenAfterRemoval: true, removalAtOrBeforeCollapse: null, removerNetWithdrawer: true, removalSizeOk: true });
  assert.equal(v.indicators.find((i) => i.id === "i1")!.met, true);
});

test("v1.2: a removal that took 36% of the pool is not 'half the pool'", () => {
  const v = classify({ ...base, t90Min: 2, removals: 1, removedUsd: 33000, removalShare: 0.96, removalShareBefore: 0.36, removerRole: "developer", priceFrozenAfterRemoval: true, removalAtOrBeforeCollapse: true, removerNetWithdrawer: true, removalSizeOk: true });
  assert.equal(v.indicators.find((i) => i.id === "i1")!.met, false);
  assert.notEqual(v.code, "W1");
});
