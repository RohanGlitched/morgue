/**
 * Coingecko client. Server-side only (the web app wraps it in src/server/cg.ts with "server-only").
 * - one request gate: at most MAX_IN_FLIGHT requests in flight, starts spaced so the rate stays
 *   under MAX_RPM (Morgue's share of the account's 500 rpm is 100 rpm)
 * - backoff on 429 / 5xx honouring Retry-After, with jitter
 * - request-keyed cache through the Storage interface (raw responses live under private/, never public)
 * - per-run call ledger (private/ledger.jsonl) and a hard call cap
 */
import { createHash } from "node:crypto";
import type { Storage } from "./storage";

export type Plan = "pro" | "demo" | "public";

const BASES: Record<Plan, string> = {
  pro: "https://pro-api.coingecko.com/api/v3",
  demo: "https://api.coingecko.com/api/v3",
  public: "https://api.coingecko.com/api/v3",
};
const HEADERS: Record<Plan, string | null> = { pro: "x-cg-pro-api-key", demo: "x-cg-demo-api-key", public: null };

export interface CgOptions {
  apiKey?: string;
  plan?: Plan;
  storage?: Storage;
  maxRpm?: number;
  maxInFlight?: number;
  callCap?: number;
  runId?: string;
  ledgerBatchMs?: number;
  log?: (msg: string) => void;
}

export interface CgResult<T = any> {
  status: number;
  body: T;
  cached: boolean;
}

export class CgError extends Error {
  constructor(public status: number, public path: string, public bodyText: string) {
    super(`Coingecko ${status} on ${path.slice(0, 120)}`);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class Coingecko {
  readonly plan: Plan;
  private key?: string;
  private storage?: Storage;
  private spacingMs: number;
  private maxInFlight: number;
  private inFlight = 0;
  private nextStart = 0;
  private waiters: (() => void)[] = [];
  callCap: number;
  calls = 0;
  cacheHits = 0;
  runId: string;
  private log: (m: string) => void;
  private opts: { ledgerBatchMs?: number } = {};
  private ledgerBuf: string[] = [];
  private ledgerTimer: ReturnType<typeof setTimeout> | null = null;

  async flushLedger() {
    if (this.ledgerTimer) clearTimeout(this.ledgerTimer);
    this.ledgerTimer = null;
    if (!this.storage || !this.ledgerBuf.length) return;
    const lines = this.ledgerBuf.splice(0);
    await this.storage.append("private/ledger.jsonl", lines.join(String.fromCharCode(10)));
  }

  constructor(o: CgOptions = {}) {
    this.opts = { ledgerBatchMs: o.ledgerBatchMs };
    this.plan = o.plan ?? "pro";
    this.key = o.apiKey;
    this.storage = o.storage;
    this.spacingMs = Math.ceil(60000 / (o.maxRpm ?? 100));
    this.maxInFlight = o.maxInFlight ?? 4;
    this.callCap = o.callCap ?? 40000;
    this.runId = o.runId ?? new Date().toISOString();
    this.log = o.log ?? (() => {});
  }

  private async acquire() {
    while (this.inFlight >= this.maxInFlight) {
      await new Promise<void>((r) => this.waiters.push(r));
    }
    this.inFlight++;
    const now = Date.now();
    const start = Math.max(now, this.nextStart);
    this.nextStart = start + this.spacingMs;
    if (start > now) await sleep(start - now);
  }
  private release() {
    this.inFlight--;
    const w = this.waiters.shift();
    if (w) w();
  }

  cacheKey(path: string) {
    return "private/cache/" + createHash("sha1").update(this.plan + path).digest("hex") + ".json";
  }

  /**
   * GET a path (starting with "/"). Cached responses are returned without a network call.
   * maxAgeSec: ignore cache entries older than this (undefined = cache forever, used for dead tokens).
   * 4xx other than 429 are cached too (e.g. "DEX not tracked") so a re-run never repeats them.
   */
  async get<T = any>(path: string, opt: { maxAgeSec?: number; noCache?: boolean } = {}): Promise<CgResult<T>> {
    const ck = this.cacheKey(path);
    if (this.storage && !opt.noCache) {
      const raw = await this.storage.get(ck);
      if (raw) {
        try {
          const c = JSON.parse(raw) as { t: number; status: number; body: T };
          if (opt.maxAgeSec == null || Date.now() / 1000 - c.t <= opt.maxAgeSec) {
            this.cacheHits++;
            return { status: c.status, body: c.body, cached: true };
          }
        } catch {
          /* corrupt cache entry: refetch */
        }
      }
    }
    if (this.calls >= this.callCap) throw new CgError(0, path, "call cap reached");
    let attempt = 0;
    for (;;) {
      await this.acquire();
      const t0 = Date.now();
      let status = 0;
      let text = "";
      let retryAfter = 0;
      try {
        this.calls++;
        const headers: Record<string, string> = { accept: "application/json" };
        const h = HEADERS[this.plan];
        if (h && this.key) headers[h] = this.key;
        const ctl = new AbortController();
        const to = setTimeout(() => ctl.abort(), 60000);
        try {
          const res = await fetch(BASES[this.plan] + path, { headers, signal: ctl.signal });
          status = res.status;
          retryAfter = Number(res.headers.get("retry-after") || 0);
          text = await res.text();
        } finally {
          clearTimeout(to);
        }
      } catch (e) {
        status = -1;
        text = String(e);
      } finally {
        this.release();
      }
      const ms = Date.now() - t0;
      if (this.storage) {
        const line = JSON.stringify({ run: this.runId, t: new Date().toISOString(), status, ms, path: path.slice(0, 200) });
        if (this.opts.ledgerBatchMs) {
          // object stores allow about one write per second per object: batch the ledger lines
          this.ledgerBuf.push(line);
          if (!this.ledgerTimer) this.ledgerTimer = setTimeout(() => void this.flushLedger(), this.opts.ledgerBatchMs);
        } else await this.storage.append("private/ledger.jsonl", line);
      }
      if (status === 429 || status >= 500 || status === -1) {
        attempt++;
        if (attempt > 5) throw new CgError(status, path, text.slice(0, 300));
        const wait = (retryAfter > 0 ? retryAfter * 1000 : 2000 * 2 ** (attempt - 1)) + Math.random() * 750;
        this.log(`backoff ${status} ${Math.round(wait)}ms ${path.slice(0, 80)}`);
        await sleep(wait);
        continue;
      }
      let body: any;
      try {
        body = JSON.parse(text);
      } catch {
        body = { _raw: text.slice(0, 500) };
      }
      if (status >= 400) body = { _http_error: status, _body: typeof body === "object" ? body : text.slice(0, 500) };
      if (this.storage) {
        await this.storage.put(ck, JSON.stringify({ t: Math.floor(Date.now() / 1000), status, body }));
      }
      if (status >= 400 && status !== 400 && status !== 404 && status !== 422) {
        // 401/403 etc: surface, but keep the cached marker for diagnosis
        this.log(`http ${status} ${path.slice(0, 100)}`);
      }
      void ms;
      return { status, body, cached: false };
    }
  }
}

/** Read a numeric string field safely. */
export function num(x: unknown): number | null {
  if (x == null) return null;
  const n = typeof x === "number" ? x : Number(x);
  return Number.isFinite(n) ? n : null;
}
