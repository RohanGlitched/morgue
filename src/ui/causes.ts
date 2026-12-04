/** UI grouping of the cause codes. Colour is CSS var --c-{k}. Liquidity removed merges W1 and W2 (indicative interval). */
import type { VerdictCode } from "@/core/causes";

export type Band = "F" | "S" | "W" | "E" | "P" | "D" | "U";
export interface BandMeta { k: Band; name: string; codes: VerdictCode[]; plain: string; lines: [string, string] }

export const BANDS: BandMeta[] = [
  { k: "F", name: "Faded pattern", codes: ["F"], plain: "Trading thinned out over days, with no single shock.", lines: ["Trading thinned out over", "days, with no single shock"] },
  { k: "S", name: "Stampede pattern", codes: ["S"], plain: "Many sellers left at once and none dominated.", lines: ["Many sellers left at once,", "none dominating"] },
  { k: "W", name: "Liquidity removed", codes: ["W1", "W2"], plain: "The pool's funds were taken out and the price froze.", lines: ["The pool\u2019s funds were taken", "out and the price froze"] },
  { k: "E", name: "Early buyers sold", codes: ["E"], plain: "Wallets that bought very cheap cashed out.", lines: ["Wallets that bought very", "cheap cashed out"] },
  { k: "P", name: "Pre-held supply sold", codes: ["P"], plain: "Wallets with no purchase recorded by Coingecko took most of the profit.", lines: ["Wallets with no purchase", "recorded took most profit"] },
  { k: "D", name: "Developer selling", codes: ["D"], plain: "The listed developer address took a large share.", lines: ["The listed developer address", "took a large share"] },
  { k: "U", name: "Undetermined", codes: ["U"], plain: "The evidence did not point to one cause.", lines: ["The evidence did not point", "to one cause"] },
];
export const BAND_OF: Record<string, BandMeta> = Object.fromEntries(BANDS.flatMap((b) => b.codes.map((c) => [c, b])));
export const CAUSE_LABEL: Record<VerdictCode, string> = {
  W1: "Liquidity removed by the developer or first provider",
  W2: "Liquidity removed by another wallet",
  P: "Pre-held supply sold",
  D: "Developer selling",
  E: "Early buyers sold",
  S: "Stampede pattern (no single seller)",
  F: "Faded pattern (slow, no single shock)",
  U: "Undetermined",
};
export const ORIGIN_LABEL: Record<string, string> = {
  pumpfun: "Graduated from pump.fun",
  "pumpswap-manual": "Pools made by hand on PumpSwap",
  "damm-launchpad": "Meteora launchpad",
  "damm-other": "Other Meteora pools",
};
export const colorVar = (k: string) => `var(--c-${k.charAt(0)})`;
