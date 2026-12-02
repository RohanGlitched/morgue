import "server-only";
import { Coingecko, type CgResult } from "@/core/cg";

/** One shared server-side client per instance. In-memory TTL cache in front of the gated client. */
const g = globalThis as unknown as { __morgueCg?: Coingecko; __morgueCache?: Map<string, { t: number; r: CgResult }> };

function client() {
  if (!g.__morgueCg) {
    g.__morgueCg = new Coingecko({
      apiKey: process.env.COINGECKO_API_KEY,
      plan: (process.env.COINGECKO_PLAN as any) || "pro",
      maxRpm: 60,
      maxInFlight: 3,
      callCap: 5000,
      runId: "web",
    });
  }
  return g.__morgueCg;
}

export async function cgGet<T = any>(path: string, ttlSec = 6 * 3600): Promise<CgResult<T> | null> {
  if (!process.env.COINGECKO_API_KEY && (process.env.COINGECKO_PLAN || "pro") !== "public") return null;
  const cache = (g.__morgueCache ??= new Map());
  const hit = cache.get(path);
  if (hit && Date.now() - hit.t < ttlSec * 1000) return hit.r as CgResult<T>;
  try {
    const r = await client().get<T>(path, { noCache: true });
    if (cache.size > 2000) cache.delete(cache.keys().next().value!);
    cache.set(path, { t: Date.now(), r });
    return r;
  } catch {
    return null;
  }
}
