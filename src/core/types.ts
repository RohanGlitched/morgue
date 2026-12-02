import type { CauseCode, ConditionCode, Mechanism, Origin, VerdictCode } from "./causes";

/** [timestamp sec, open, high, low, close, volume usd] ascending */
export type Candle = [number, number, number, number, number, number];

export interface Trader {
  address: string;
  label: string | null;
  realized: number;
  buyUsd: number;
  sellUsd: number;
  buyCount: number;
  sellCount: number;
  avgBuy: number | null;
  avgSell: number | null;
  explorer: string | null;
}

export interface LiqEvent {
  tx: string;
  from: string;
  t: number;
  kind: "add" | "remove";
  quoteAmount: number;
  baseAmount: number;
  usd: number;
}

export interface WindowTrade {
  tx: string;
  from: string;
  t: number;
  kind: "buy" | "sell";
  usd: number;
}

/** Everything the classifier needs for one token. Built by the worker from Coingecko responses. */
export interface Evidence {
  mint: string;
  symbol: string;
  name: string;
  decimals: number | null;
  imageUrl: string | null;
  isNsfw: boolean | null;
  pool: string;
  poolName: string;
  dex: "pumpswap" | "meteora-damm-v2";
  quoteMint: string;
  poolCreatedAt: number;
  snapshotAt: number;
  reserveNowUsd: number | null;
  lastTradeAt: number | null;
  launchpad: { completed: boolean; completedAt: number | null; migratedPool: string | null } | null;
  day: Candle[];
  minute: Candle[] | null;
  info: {
    developer: string | null;
    developerPct: number | null;
    mintAuthority: string | null;
    freezeAuthority: string | null;
    holdersNow: number | null;
    gtScore: number | null;
  } | null;
  holders: [number, number][] | null;
  traders: Trader[] | null;
  liq: { tracked: boolean; events: LiqEvent[]; truncated: boolean } | null;
  quoteBalanceNow: number | null;
  windowTrades: { from: number; to: number; trades: WindowTrade[]; truncated: boolean } | null;
  solDaily: Record<number, number>;
  developerTokenCount: number;
}

export interface Indicator {
  id: string;
  label: string;
  met: boolean | null; // null = not computable (missing data)
  value: string;
  source: string;
}

export interface Features {
  dead: boolean;
  deadReason: string;
  peakDayVolume: number;
  volumeThreshold: number;
  lastBreathAt: number | null;
  recent14Volume: number;
  peakClose: number | null;
  peakAt: number | null;
  collapseAt: number | null;
  t90Min: number | null;
  mechanism: Mechanism;
  timeOfDeathAt: number;
  timeOfDeathBasis: string;
  moneyIn: number;
  moneyOut: number;
  profitTaken: number;
  lossTaken: number;
  traderCount: number;
  zeroBuyShare: number | null;
  zeroBuyCount: number;
  earlyShare: number | null;
  devShare: number | null;
  topProfitShare: number | null;
  devWindowSellShare: number | null;
  windowSellers: number | null;
  topWindowSellerShare: number | null;
  windowSellUsd: number | null;
  removals: number;
  removedUsd: number;
  removalShare: number | null;
  removerRole: "developer" | "first-provider" | "other" | null;
  remover: string | null;
  largestRemovalAt: number | null;
  priceFrozenAfterRemoval: boolean | null;
  minutesAfterGraduation: number | null;
  sol7d: number | null;
  holdersPeak: number | null;
  holdersAtDeath: number | null;
  ageAtDeathHours: number;
  origin: Origin;
  conditions: ConditionCode[];
  excluded: string | null;
  pending: boolean;
  missing: string[];
}

export interface Verdict {
  code: VerdictCode;
  status: "probable" | "possible" | "undetermined";
  top: CauseCode | null;
  posterior: Partial<Record<CauseCode, number>>;
  possible: CauseCode[];
  reason: string;
  indicators: Indicator[];
}

export interface WalletRow {
  address: string;
  label: string | null;
  realized: number;
  buyUsd: number;
  sellUsd: number;
  buyCount: number;
  sellCount: number;
  avgBuy: number | null;
  tags: string[];
}

export interface CaseFile {
  caseNo: string;
  mint: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  pool: string;
  poolName: string;
  dex: string;
  origin: Origin;
  bornAt: number;
  diedAt: number;
  diedBasis: string;
  lastBreathAt: number | null;
  lastTradeAt: number | null;
  ageAtDeathHours: number;
  graduatedAt: number | null;
  mechanism: Mechanism;
  t90Min: number | null;
  verdict: Omit<Verdict, "indicators">;
  indicators: Indicator[];
  conditions: ConditionCode[];
  money: { in: number; out: number; profit: number; loss: number; traders: number };
  shares: { zeroBuy: number | null; early: number | null; developer: number | null };
  wallets: WalletRow[];
  removals: { count: number; usd: number; share: number | null; role: string | null; events: LiqEvent[] };
  window: { from: number; to: number; sellers: number | null; topShare: number | null; sellUsd: number | null } | null;
  holders: { peak: number | null; atDeath: number | null; now: number | null; series: [number, number][] };
  developer: { address: string | null; pctNow: number | null; sharedCount: number };
  chart: { day: [number, number, number][]; minute: [number, number, number][] | null };
  peakAt: number | null;
  collapseAt: number | null;
  peakClose: number | null;
  sol7d: number | null;
  pending: boolean;
  missing: string[];
  retrievedAt: number;
  hash: string;
}

export interface IndexEntry {
  caseNo: string;
  mint: string;
  symbol: string;
  name: string;
  origin: Origin;
  dex: string;
  bornAt: number;
  diedAt: number;
  ageAtDeathHours: number;
  mechanism: Mechanism;
  code: VerdictCode;
  status: Verdict["status"];
  p: number | null;
  moneyIn: number;
  profit: number;
  topWallet: string | null;
  topRealized: number | null;
  pending: boolean;
  posterior: Partial<Record<CauseCode, number>>;
}
