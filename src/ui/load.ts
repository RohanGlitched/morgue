import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { cache } from "react";

const BASE = process.env.MORGUE_DATA_BASE_URL || "";
const ROOT = path.join(process.cwd(), "data", "public", "v1");
/** Optional published file (validation, method, reconciliation...). Returns null when the backend has not produced it yet. */
export const loadOptional = cache(async (rel: string): Promise<any | null> => {
  try {
    if (BASE) { const r = await fetch(`${BASE.replace(/\/$/, "")}/v1/${rel}`, { next: { revalidate: 3600 } }); return r.ok ? await r.json() : null; }
    return JSON.parse(await fs.readFile(path.join(ROOT, rel), "utf8"));
  } catch { return null; }
});
