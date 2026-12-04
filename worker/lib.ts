import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { Coingecko, num } from "../src/core/cg";
import { storageFromEnv } from "../src/core/storage";
import type { Candle, LiqEvent, Trader, WindowTrade } from "../src/core/types";

export const ROOT = path.resolve(__dirname, "..");

export function loadEnv() {
  for (const f of [".env.local", ".env"]) {
    const fp = path.join(ROOT, f);
    if (!existsSync(fp)) continue;
    for (const line of readFileSync(fp, "utf8").split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m && process.env[m[1]] == null) process.env[m[1]] = m[2].replace(/^"|"$/g, "");
    }
  }
}

export const storage = storageFromEnv(path.join(ROOT, "data"));

export function makeClient(runId: string) {
  loadEnv();
  return new Coingecko({
    apiKey: process.env.COINGECKO_API_KEY,
    plan: (process.env.COINGECKO_PLAN as any) || "pro",
    storage,
    maxRpm: Number(process.env.MORGUE_RPM || 85),
    maxInFlight: 4,
    callCap: Number(process.env.MORGUE_CALL_CAP || 40000),
    runId,
    ledgerBatchMs: process.env.STORE_DRIVER === "gcs" ? 5000 : 0,
    log: (m) => console.log("  [cg]", m),
  });
}

export const SOL = "So11111111111111111111111111111111111111112";
export const QUOTES = new Set([SOL, "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"]);
/** Base tokens that are never cohort members (SOL, stables, liquid staking tokens, majors). */
export const MAJORS = new Set([
  SOL,
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
  "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So",
  "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn",
  "bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1",
  "jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v",
  "5oVNBeEEQvYi1cX3ir8Dx5n1P7pdxydbGF2X4TxVusJm",
  "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
  "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
  "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
  "USD1ttGY1N17NEEHLmELoaybftRBUSErhqYiQzvEmuB",
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo",
  "USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwcA",
]);

export const nowSec = () => Math.floor(Date.now() / 1000);
export const iso = (t: number) => new Date(t * 1000).toISOString();
export const isoMin = (t: number) => new Date(t * 1000).toISOString().slice(0, 16);
export const mintOf = (id: string | undefined) => (id ? id.replace(/^solana_/, "") : "");

export function candles(body: any): Candle[] {
  const l = body?.data?.attributes?.ohlcv_list;
  if (!Array.isArray(l)) return [];
  return l
    .map((c: any[]) => c.map(Number) as Candle)
    .filter((c: Candle) => c.every((x) => Number.isFinite(x)))
    .sort((a: Candle, b: Candle) => a[0] - b[0]);
}

export function traders(body: any): Trader[] | null {
  const l = body?.data?.attributes?.traders;
  if (!Array.isArray(l)) return null;
  return l.map((t: any) => ({
    address: t.address,
    label: t.label || t.name || null,
    realized: num(t.realized_pnl_usd) ?? 0,
    buyUsd: num(t.total_buy_usd) ?? 0,
    sellUsd: num(t.total_sell_usd) ?? 0,
    buyCount: Number(t.total_buy_count) || 0,
    sellCount: Number(t.total_sell_count) || 0,
    avgBuy: num(t.average_buy_price_usd),
    avgSell: num(t.average_sell_price_usd),
    explorer: t.explorer_url || null,
  }));
}

export function liqEvents(items: any[]): LiqEvent[] {
  return items.map((e: any) => {
    const a = e.attributes || e;
    return {
      tx: a.tx_hash,
      from: a.tx_from_address,
      t: Math.floor(Date.parse(a.block_timestamp) / 1000),
      kind: a.kind === "add" ? "add" : "remove",
      quoteAmount: num(a.quote_token_amount) ?? 0,
      baseAmount: num(a.base_token_amount) ?? 0,
      usd: num(a.volume_in_usd) ?? 0,
    } as LiqEvent;
  });
}

export function windowTrades(items: any[]): WindowTrade[] {
  return items.map((e: any) => {
    const a = e.attributes || e;
    return {
      tx: a.tx_hash,
      from: a.tx_from_address,
      t: Math.floor(Date.parse(a.block_timestamp) / 1000),
      kind: a.kind === "buy" ? "buy" : "sell",
      usd: num(a.volume_in_usd) ?? 0,
    } as WindowTrade;
  });
}

export async function pool<T>(items: T[], n: number, fn: (x: T, i: number) => Promise<void>) {
  let i = 0;
  const workers = Array.from({ length: n }, async () => {
    for (;;) {
      const k = i++;
      if (k >= items.length) return;
      try {
        await fn(items[k], k);
      } catch (e) {
        console.log("  ! item failed", k, String(e).slice(0, 200));
      }
    }
  });
  await Promise.all(workers);
}
