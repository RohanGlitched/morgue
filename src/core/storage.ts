/**
 * One storage interface for the worker and the web app.
 * Local files now (data/), GCS later (same keys: "public/v1/..." and "private/...").
 * "private/" holds raw Coingecko responses and the call ledger and is never published.
 */
import { promises as fs } from "node:fs";
import path from "node:path";

export interface Storage {
  get(key: string): Promise<string | null>;
  put(key: string, body: string): Promise<void>;
  append(key: string, line: string): Promise<void>;
  exists(key: string): Promise<boolean>;
  list(prefix: string): Promise<string[]>;
}

export class LocalStorage implements Storage {
  constructor(private root: string) {}
  private p(key: string) {
    const clean = key.replace(/\\/g, "/").replace(/\.\.+/g, ".");
    return path.join(this.root, clean);
  }
  async get(key: string) {
    try {
      return await fs.readFile(this.p(key), "utf8");
    } catch {
      return null;
    }
  }
  async put(key: string, body: string) {
    const fp = this.p(key);
    await fs.mkdir(path.dirname(fp), { recursive: true });
    const tmp = fp + ".tmp" + process.pid;
    await fs.writeFile(tmp, body, "utf8");
    await fs.rename(tmp, fp);
  }
  async append(key: string, line: string) {
    const fp = this.p(key);
    await fs.mkdir(path.dirname(fp), { recursive: true });
    await fs.appendFile(fp, line.endsWith("\n") ? line : line + "\n", "utf8");
  }
  async exists(key: string) {
    try {
      await fs.access(this.p(key));
      return true;
    } catch {
      return false;
    }
  }
  async list(prefix: string) {
    const dir = this.p(prefix);
    try {
      const names = await fs.readdir(dir);
      return names.map((n) => path.posix.join(prefix, n));
    } catch {
      return [];
    }
  }
}

/**
 * Local files by default (data/). STORE_DRIVER=gcs, or running on Vercel with GCS_BUCKET set, switches to the bucket
 * (keyless: VM metadata token, Vercel OIDC to workload identity federation, or the gcloud login).
 */
export function storageFromEnv(root = path.join(process.cwd(), "data")): Storage {
  const gcs = process.env.STORE_DRIVER === "gcs" || (!!process.env.VERCEL && !!process.env.GCS_BUCKET && process.env.STORE_DRIVER !== "local");
  if (gcs && process.env.GCS_BUCKET) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { GcsStorage } = require("./gcs") as typeof import("./gcs");
    return new GcsStorage(process.env.GCS_BUCKET, { cacheMs: 60_000 });
  }
  return new LocalStorage(root);
}

export async function getJSON<T>(s: Storage, key: string): Promise<T | null> {
  const raw = await s.get(key);
  if (raw == null) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function putJSON(s: Storage, key: string, value: unknown, pretty = false) {
  await s.put(key, JSON.stringify(value, null, pretty ? 1 : 0));
}
