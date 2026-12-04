/**
 * Google Cloud Storage behind the Storage interface, with no keys anywhere:
 *  - on the worker VM: the metadata server's token for the VM's service account;
 *  - on Vercel: the function's OIDC token exchanged at Google STS (workload identity federation, GCS_WIF_AUDIENCE);
 *  - on a laptop: the gcloud login (`gcloud auth print-access-token`).
 * Same keys as the local files ("public/v1/...", "private/..."), so the worker writes and the site reads one layout.
 * Appends are read-modify-write guarded by the object generation and retried on conflict.
 */
import { execSync } from "node:child_process";
import type { Storage } from "./storage";

let token: { value: string; exp: number } | null = null;

async function vercelOidcToken(): Promise<string | null> {
  try {
    const mod = (await import("@vercel/oidc").catch(() => null)) as { getVercelOidcToken?: () => Promise<string> } | null;
    if (mod?.getVercelOidcToken) return await mod.getVercelOidcToken();
  } catch {
    /* fall through */
  }
  return process.env.VERCEL_OIDC_TOKEN || null;
}

async function accessToken(): Promise<string> {
  if (token && token.exp - 120 > Date.now() / 1000) return token.value;
  if (!process.env.VERCEL) {
    try {
      const r = await fetch("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token", { headers: { "Metadata-Flavor": "Google" }, signal: AbortSignal.timeout(800) });
      if (r.ok) {
        const j = (await r.json()) as { access_token: string; expires_in: number };
        token = { value: j.access_token, exp: Date.now() / 1000 + j.expires_in };
        return token.value;
      }
    } catch {
      /* not on a GCP VM */
    }
  }
  const aud = process.env.GCS_WIF_AUDIENCE;
  const oidc = aud ? await vercelOidcToken() : null;
  if (aud && oidc) {
    const r = await fetch("https://sts.googleapis.com/v1/token", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        grantType: "urn:ietf:params:oauth:grant-type:token-exchange",
        audience: aud,
        scope: "https://www.googleapis.com/auth/devstorage.read_write",
        requestedTokenType: "urn:ietf:params:oauth:token-type:access_token",
        subjectTokenType: "urn:ietf:params:oauth:token-type:jwt",
        subjectToken: oidc,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) throw new Error(`GCS federation: HTTP ${r.status}`);
    const j = (await r.json()) as { access_token: string; expires_in: number };
    token = { value: j.access_token, exp: Date.now() / 1000 + j.expires_in };
    return token.value;
  }
  for (const cmd of ["gcloud auth print-access-token", "gcloud auth application-default print-access-token"]) {
    try {
      const t = execSync(cmd, { stdio: ["ignore", "pipe", "ignore"], timeout: 30_000 }).toString().trim();
      if (t.length > 20) {
        token = { value: t, exp: Date.now() / 1000 + 40 * 60 };
        return t;
      }
    } catch {
      /* next */
    }
  }
  throw new Error("No Google Cloud credentials (metadata server, workload identity and gcloud all unavailable).");
}

class PreconditionFailed extends Error {}

export class GcsStorage implements Storage {
  private base: string;
  private upload: string;
  private cache = new Map<string, { at: number; text: string | null }>();
  private queue = new Map<string, Promise<void>>();
  constructor(private bucket: string, private opts: { cacheMs?: number } = {}) {
    this.base = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}/o`;
    this.upload = `https://storage.googleapis.com/upload/storage/v1/b/${encodeURIComponent(bucket)}/o`;
  }
  private name(key: string) {
    return key.replace(/\\/g, "/").replace(/\.\.+/g, ".").replace(/^\/+/, "");
  }
  private async auth() {
    return { authorization: `Bearer ${await accessToken()}` };
  }
  private async f(url: string, init: RequestInit & { signal?: any }, timeoutMs: number): Promise<Response> {
    // retry transient network errors (stale keep-alive sockets after long idle gaps)
    for (let a = 0; ; a++) {
      try {
        return await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
      } catch (e) {
        if (a >= 3) throw e;
        await new Promise((r) => setTimeout(r, 500 * (a + 1)));
      }
    }
  }
  private async readGen(key: string): Promise<{ text: string; gen: string } | null> {
    const n = this.name(key);
    const ttl = this.opts.cacheMs ?? 0;
    const c = this.cache.get(n);
    if (ttl && c && Date.now() - c.at < ttl) return c.text === null ? null : { text: c.text, gen: "0" };
    const r = await this.f(`${this.base}/${encodeURIComponent(n)}?alt=media`, { headers: await this.auth() }, 20_000);
    if (r.status === 404) {
      if (ttl) this.cache.set(n, { at: Date.now(), text: null });
      return null;
    }
    if (!r.ok) throw new Error(`GCS read ${n}: HTTP ${r.status}`);
    const text = await r.text();
    if (ttl) {
      if (this.cache.size > 300) this.cache.delete(this.cache.keys().next().value!);
      this.cache.set(n, { at: Date.now(), text });
    }
    return { text, gen: r.headers.get("x-goog-generation") ?? "0" };
  }
  async get(key: string) {
    return (await this.readGen(key))?.text ?? null;
  }
  private async write(key: string, body: string, ifGen?: string) {
    const n = this.name(key);
    const q = new URLSearchParams({ uploadType: "media", name: n });
    if (ifGen !== undefined) q.set("ifGenerationMatch", ifGen);
    const type = key.endsWith(".json") ? "application/json" : key.endsWith(".jsonl") ? "application/x-ndjson" : "text/plain; charset=utf-8";
    const r = await this.f(`${this.upload}?${q}`, { method: "POST", headers: { ...(await this.auth()), "content-type": type, "cache-control": "no-store" }, body }, 60_000);
    if (r.status === 412) throw new PreconditionFailed(n);
    if (!r.ok) throw new Error(`GCS write ${n}: HTTP ${r.status}`);
    this.cache.delete(n);
  }
  async put(key: string, body: string) {
    await this.write(key, body);
  }
  append(key: string, line: string) {
    const n = this.name(key);
    const prev = this.queue.get(n) ?? Promise.resolve();
    const l = line.replace(/\n+$/, "") + "\n";
    const next = prev.then(async () => {
      for (let i = 0; i < 6; i++) {
        this.cache.delete(n);
        const cur = await this.readGen(key);
        try {
          await this.write(key, (cur?.text ?? "") + l, cur?.gen ?? "0");
          return;
        } catch (e) {
          if (!(e instanceof PreconditionFailed)) throw e;
          await new Promise((r) => setTimeout(r, 100 * 2 ** i + Math.random() * 100));
        }
      }
      throw new Error("GCS append " + n + ": too many conflicts");
    });
    this.queue.set(n, next.catch(() => {}));
    return next;
  }
  async exists(key: string) {
    return (await this.get(key)) !== null;
  }
  async list(prefix: string) {
    const p = this.name(prefix).replace(/\/?$/, "/");
    const out: string[] = [];
    let pageToken: string | undefined;
    do {
      const q = new URLSearchParams({ prefix: p, maxResults: "1000", fields: "items(name),nextPageToken" });
      if (pageToken) q.set("pageToken", pageToken);
      const r = await fetch(`${this.base}?${q}`, { headers: await this.auth(), signal: AbortSignal.timeout(20_000) });
      if (!r.ok) throw new Error(`GCS list ${p}: HTTP ${r.status}`);
      const j = (await r.json()) as { items?: { name: string }[]; nextPageToken?: string };
      out.push(...(j.items ?? []).map((i) => i.name));
      pageToken = j.nextPageToken;
    } while (pageToken);
    return out.sort();
  }
}
