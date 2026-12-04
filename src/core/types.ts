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
  /** share of the pool's quote reserve taken by the largest removal group, read from the removal transactions (worker/removal-reserve.ts) */
  removalVault?: { share: number | null; preQuote?: number | null; removedQuote?: number | null; error?: string } | null;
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
  roundTripWallets: number;
  roundTripIn: number;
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
  removalAtOrBeforeCollapse: boolean | null;
  /** removal share against the pool's quote reserve just before the removal (rules v1.2 amended Dec 4; null when not read) */
  removalShareBefore: number | null;
  /** the removing wallet sold $500 or more into the pool within 60 seconds of the removal (null when the trades window does not cover it) */
  removerSoldWithin60s: boolean | null;
  removerNetWithdrawer: boolean | null;
  removalSizeOk: boolean | null;
  peakLiquidityUsd: number | null;
  /** v1.2: the token's holder history starts 30 or more days before the pool (an old token re-pooled) */
  repooled: boolean;
  /** v1.2: the recorded peak is after the time of death */
  peakAfterDeath: boolean;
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
  /** https://solscan.io/account/{address} */
  solscan: string;
  /** Coingecko's own explorer_url for the wallet, when present */
  explorer: string | null;
  /** "No purchase recorded by Coingecko": total_buy_count = 0 (never "insider") */
  noBuyRecorded: boolean;
  /** v1.1: 20+ buys and 20+ sells, totals within 3%. Shown, but excluded from money in and every share. */
  roundTrip: boolean;
  label: string | null;
  realized: number;
  buyUsd: number;
  sellUsd: number;
  buyCount: number;
  sellCount: number;
  avgBuy: number | null;
  tags: string[];
}

export interface EvidenceItem {
  label: string;
  tx?: string;
  wallet?: string;
  t: number;
  note: string;
  usd?: number;
}

export interface Citation {
  text: string;
  markdown: string;
  bibtex: string;
}

export interface CaseFile {
  rules: string;
  /** Coingecko endpoint paths used for this case (templates) */
  endpoints: string[];
  evidence: EvidenceItem[];
  /** The last recorded trade's tx hash is not exposed by the endpoints we use; null unless known. */
  lastTradeTx: string | null;
  citation: Citation;
  /** path of the 1200x630 share card route for this case */
  ogImage: string;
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
  removals: { count: number; usd: number; share: number | null; role: string | null; events: LiqEvent[]; /** share of the pool's quote reserve just before the largest removal (read from the removal transaction) */ shareBefore?: number | null; /** the remover sold into the pool within 60 s of the removal */ soldWithin60s?: boolean | null };
  window: { from: number; to: number; sellers: number | null; topShare: number | null; sellUsd: number | null } | null;
  holders: { peak: number | null; atDeath: number | null; now: number | null; series: [number, number][] };
  developer: { address: string | null; pctNow: number | null; sharedCount: number };
  chart: { day: [number, number, number][]; minute: [number, number, number][] | null };
  peakAt: number | null;
  collapseAt: number | null;
  peakClose: number | null;
  sol7d: number | null;
  /** v1.2 sensitivity: a strict, absolute definition of cessation (see strictDeath in rules/features.ts) */
  /** rules v1.2: the W gate passed (needed to re-run the real classifier from the published indicators) */
  wGatePass?: boolean;
  strictDeath?: { met: boolean; reserveUsd: number | null; maxDailyVolume7d: number };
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
  /** "0.8-1", "0.6-0.8", "0.4-0.6" or "under 0.4"; null when no cause was ranked */
  pBand: string | null;
  rules: string;
  moneyIn: number;
  profit: number;
  topWallet: string | null;
  topRealized: number | null;
  pending: boolean;
  posterior: Partial<Record<CauseCode, number>>;
}
