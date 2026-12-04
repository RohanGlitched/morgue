import "server-only";
import { num } from "@/core/cg";
import { cgGet } from "@/server/cg";

export interface Vital {
  priceUsd: number | null;
  reserveUsd: number | null;
  volume24h: number | null;
  lastTrade: number | null;
  symbol: string | null;
  name: string | null;
}

/** Coingecko onchain vitals (price, reserve, 24h volume) for mints, 30 per call, cached 6 h. Mainnet only. */
export async function vitalsFor(mints: string[]): Promise<{ vitals: Map<string, Vital>; ok: boolean }> {
  const out = new Map<string, Vital>();
  let ok = true;
  const list = [...new Set(mints)];
  for (let i = 0; i < list.length; i += 30) {
    const r = await cgGet(`/onchain/networks/solana/tokens/multi/${list.slice(i, i + 30).join(",")}?include_inactive_source=true`);
    if (!r) ok = false;
    for (const t of r?.body?.data ?? []) {
      const a = t.attributes;
      out.set(a.address, {
        priceUsd: num(a.price_usd),
        reserveUsd: num(a.total_reserve_in_usd),
        volume24h: num(a.volume_usd?.h24),
        lastTrade: a.last_trade_timestamp ? Number(a.last_trade_timestamp) : null,
        symbol: a.symbol ?? null,
        name: a.name ?? null,
      });
    }
  }
  return { vitals: out, ok };
}

/** The value guard: burial of an account worth this much or more needs an explicit override. */
export const VALUE_GUARD_USD = 5;
/** A token still trading more than this in 24 hours is not buried, whatever the register says. */
export const LIVE_VOLUME_USD = 1000;
