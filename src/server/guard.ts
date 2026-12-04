import "server-only";
import { evaluateGuard } from "@/core/guard";
import type { Cluster, TokenAccount } from "@/core/solana";
import { vitalsFor } from "@/server/price";

export { VALUE_GUARD_USD, LIVE_VOLUME_USD } from "@/core/guard";

export class GuardError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/**
 * Throws GuardError unless every picked account may be burned. Devnet has no market, so nothing is checked there.
 * Fails closed when Coingecko cannot be reached. Used by /api/bury and by the Actions (Blink) path.
 */
export async function assertBurnable(cluster: Cluster, picked: TokenAccount[], inRegister: (mint: string) => { symbol: string } | undefined, allow: Set<string> = new Set()): Promise<void> {
  if (cluster !== "mainnet-beta") return;
  const { vitals, ok } = await vitalsFor(picked.map((a) => a.mint));
  if (!ok) throw new GuardError("Coingecko did not answer, so Morgue cannot check what these tokens are worth. Nothing was prepared; try again in a minute.", 503);
  const r = evaluateGuard(picked, vitals, inRegister, allow);
  if (!r.ok) throw new GuardError("Not buried: " + r.refused.map((x) => x.reason).join("; "), 409);
}

/** Like assertBurnable but drops refused accounts and reports why, for the Blink where the user cannot tick rows. */
export async function filterBurnable(cluster: Cluster, picked: TokenAccount[], inRegister: (mint: string) => { symbol: string } | undefined): Promise<{ allowed: TokenAccount[]; refused: { account: string; reason: string }[] }> {
  if (cluster !== "mainnet-beta") return { allowed: picked, refused: [] };
  const { vitals, ok } = await vitalsFor(picked.map((a) => a.mint));
  if (!ok) throw new GuardError("Coingecko did not answer, so Morgue cannot check what these tokens are worth. Nothing was prepared; try again in a minute.", 503);
  const r = evaluateGuard(picked, vitals, inRegister);
  return { allowed: r.allowed, refused: r.refused };
}
