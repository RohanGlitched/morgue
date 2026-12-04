/**
 * The one burn guard. Every path that builds a burial (the site's POST /api/bury and the Blink at /api/actions/*) calls it
 * on mainnet before building anything. Pure function: the caller supplies the Coingecko vitals.
 * An account is refused when: its token has no Morgue case file and is not confirmed dead by Coingecko (under $1,000 of
 * liquidity and under $100 of 24-hour volume); or it traded $1,000 or more in the last 24 hours; or it is worth $5 or more
 * and the owner did not explicitly allow that account. No vitals at all is handled by the caller (fail closed).
 */
import type { TokenAccount } from "./solana";

export const VALUE_GUARD_USD = 5;
export const LIVE_VOLUME_USD = 1000;
export const DEAD_RESERVE_USD = 1000;
export const DEAD_VOLUME_USD = 100;

export interface GuardVital {
  priceUsd: number | null;
  reserveUsd: number | null;
  volume24h: number | null;
}

export function evaluateGuard(
  accounts: TokenAccount[],
  vitals: Map<string, GuardVital>,
  inRegister: (mint: string) => { symbol: string } | undefined,
  allow: Set<string> = new Set(),
): { ok: boolean; refused: { account: string; reason: string }[]; allowed: TokenAccount[] } {
  const refused: { account: string; reason: string }[] = [];
  const allowed: TokenAccount[] = [];
  for (const a of accounts) {
    const v = vitals.get(a.mint);
    const c = inRegister(a.mint);
    const value = (v?.priceUsd ?? 0) * a.uiAmount;
    const label = c?.symbol ?? a.mint.slice(0, 4) + "…";
    let reason: string | null = null;
    if (!c && !(v && (v.reserveUsd ?? 0) < DEAD_RESERVE_USD && (v.volume24h ?? 0) < DEAD_VOLUME_USD)) reason = `${label}: no Morgue case file and not confirmed dead by Coingecko`;
    else if ((v?.volume24h ?? 0) >= LIVE_VOLUME_USD) reason = `${label}: traded $${Math.round(v!.volume24h!).toLocaleString("en-US")} in the last 24 hours, so it is not dead`;
    else if (value >= VALUE_GUARD_USD && !allow.has(a.pubkey)) reason = `${label}: worth about $${value.toFixed(2)} now (limit $${VALUE_GUARD_USD}); sell it or allow it explicitly`;
    if (reason) refused.push({ account: a.pubkey, reason });
    else allowed.push(a);
  }
  return { ok: refused.length === 0, refused, allowed };
}
