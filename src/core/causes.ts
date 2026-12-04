/** Morgue cause codes, mechanisms and contributing conditions (rules v1). Shared by worker and web. */

export const RULES_VERSION = "1.2";

export type CauseCode = "W1" | "W2" | "P" | "D" | "E" | "S" | "F";
export type VerdictCode = CauseCode | "U";
export type Mechanism = "sudden" | "rapid" | "slow" | "drained";

export interface CauseMeta {
  code: VerdictCode;
  family: "W" | "P" | "D" | "E" | "S" | "F" | "U";
  name: string;
  short: string;
  plain: string;
  color: string;
}

export const CAUSES: Record<VerdictCode, CauseMeta> = {
  W1: {
    code: "W1",
    family: "W",
    name: "Liquidity withdrawn by the developer address or first liquidity provider",
    short: "Liquidity withdrawn (developer or first provider)",
    plain:
      "Half or more of what was left in the pool was taken out in one 48-hour window, by the address Coingecko lists as the developer or by whoever first added liquidity. The price then froze.",
    color: "#2C6E9F",
  },
  W2: {
    code: "W2",
    family: "W",
    name: "Liquidity withdrawn by another wallet",
    short: "Liquidity withdrawn (other wallet)",
    plain: "Same as W1, but the wallet that took the liquidity out is neither the developer address nor the first provider.",
    color: "#2C6E9F",
  },
  P: {
    code: "P",
    family: "P",
    name: "Pre-held supply dumped",
    short: "Pre-held supply dumped",
    plain:
      "Wallets with no purchase recorded by Coingecko took at least half of all realized profit among the 50 most profitable wallets, and the price fell 90% within a day.",
    color: "#A9531C",
  },
  D: {
    code: "D",
    family: "D",
    name: "Developer-address selling",
    short: "Developer-address selling",
    plain:
      "The address Coingecko lists as the token's developer took a quarter or more of realized profit, or of large sells while the price collapsed.",
    color: "#8B3F8F",
  },
  E: {
    code: "E",
    family: "E",
    name: "Early-wallet selling",
    short: "Early-wallet selling",
    plain:
      "Wallets that bought at under a tenth of the peak price took 60% or more of realized profit, and the price fell 90% within a day.",
    color: "#A87A06",
  },
  S: {
    code: "S",
    family: "S",
    name: "Stampede (no single seller)",
    short: "Stampede (no single seller)",
    plain: "A pattern, not a cause: a fast fall in which 20 or more wallets sold $500 or more during the collapse. It does not say why the fall started.",
    color: "#4652B5",
  },
  F: {
    code: "F",
    family: "F",
    name: "Faded (slow, no single shock)",
    short: "Faded (slow, no single shock)",
    plain: "A pattern, not a cause: no 90% fall within a day of the peak. Trading thinned out over days or weeks. It is the absence of a fast fall, not an identified cause.",
    color: "#3F8C57",
  },
  U: {
    code: "U",
    family: "U",
    name: "Undetermined",
    short: "Undetermined",
    plain: "The evidence does not point clearly to one cause, or data needed for a call was missing. Shown and counted, never forced.",
    color: "#8C969A",
  },
};

export const CAUSE_ORDER: VerdictCode[] = ["W1", "W2", "P", "D", "E", "S", "F", "U"];

export const MECHANISMS: Record<Mechanism, { name: string; plain: string }> = {
  sudden: { name: "Sudden collapse", plain: "Price fell 90% from its peak within 10 minutes and never recovered past 30%." },
  rapid: { name: "Rapid decline", plain: "Price fell 90% from its peak within 24 hours and never recovered past 30%." },
  slow: { name: "Slow decline", plain: "The fall took longer than a day, or trading simply stopped." },
  drained: { name: "Drained", plain: "The pool was emptied by liquidity removals and the price froze: nothing traded above the threshold afterwards." },
};

export type ConditionCode = "X1" | "X2" | "X3" | "X4" | "X5" | "X6" | "X7" | "X8";
export const CONDITIONS: Record<ConditionCode, string> = {
  X1: "SOL fell 15% or more in the 7 days before the collapse",
  X2: "Mint authority still live",
  X3: "Freeze authority still live",
  X4: "Developer address held 20% or more at death",
  X5: "Developer address is shared with 3 or more tokens in the register",
  X6: "Copycat name of an older, larger token",
  X7: "Wash-like volume (peak daily volume 10 times the money put in by the 50 most profitable wallets)",
  X8: "Collapse within 10 minutes of graduating from the launchpad",
};

export type Origin = "pumpfun" | "pumpswap-manual" | "damm-launchpad" | "damm-other";
export const ORIGINS: Record<Origin, { name: string; plain: string }> = {
  pumpfun: { name: "pump.fun graduates", plain: "Bonding curve on pump.fun, then migrated to PumpSwap with the liquidity locked at migration." },
  "pumpswap-manual": { name: "Manual PumpSwap pools", plain: "PumpSwap pools created by hand, where the creator holds and can withdraw the liquidity." },
  "damm-launchpad": { name: "Meteora DAMM v2, launchpad graduates", plain: "Tokens that graduated from a launchpad bonding curve into a Meteora DAMM v2 pool." },
  "damm-other": { name: "Meteora DAMM v2, other pools", plain: "Meteora DAMM v2 pools created directly." },
};
