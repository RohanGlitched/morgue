import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { cache } from "react";
import type { CaseFile, IndexEntry } from "@/core/types";
import type { Report } from "@/core/report";

const BASE = process.env.MORGUE_DATA_BASE_URL || "";
const ROOT = path.join(process.cwd(), "data", "public", "v1");

async function read<T>(rel: string): Promise<T | null> {
  try {
    if (BASE) {
      const r = await fetch(`${BASE.replace(/\/$/, "")}/v1/${rel}`, { next: { revalidate: 3600 } });
      return r.ok ? ((await r.json()) as T) : null;
    }
    return JSON.parse(await fs.readFile(path.join(ROOT, rel), "utf8")) as T;
  } catch {
    return null;
  }
}

export interface IndexFile {
  rules: string;
  snapshotAt: number | null;
  generatedAt: number;
  cases: IndexEntry[];
}

export const getIndex = cache(async (): Promise<IndexFile> => (await read<IndexFile>("index.json")) ?? { rules: "1.0", snapshotAt: null, generatedAt: 0, cases: [] });
export const getCase = cache(async (mint: string) => (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint) ? await read<CaseFile>(`cases/${mint}.json`) : null));
export const getReport = cache(async () => await read<Report>("report.json"));
export const getFunnel = cache(async () => await read<Record<string, any>>("funnel.json"));
export const getGoldIndex = cache(async () => await read<{ seed: number; n: number; packets: string[] }>("gold/index.json"));
export const getGold = cache(async (id: string) => (/^G\d{3}$/.test(id) ? await read<Record<string, any>>(`gold/${id}.json`) : null));
