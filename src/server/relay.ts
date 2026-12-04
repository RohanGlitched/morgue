import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { getTransactionDecoder } from "@solana/kit";
import { decodeBurial } from "@/core/burialDecode";

/**
 * The relay (PUT /api/bury) sends a wallet-signed transaction to the cluster so the browser does not need a CORS-friendly RPC.
 * It only relays a transaction that (1) passes the burial decoder (burn, close, rent to the signer, memo, nothing else) and
 * (2) carries a receipt: an HMAC over the message bytes that the server issued when it built that exact transaction.
 * The blockhash inside the message expires in about 90 seconds, so a receipt is short-lived by construction.
 */
const secret = () => process.env.MORGUE_RELAY_SECRET || "";

export const messageBytes = (wire: Uint8Array) => getTransactionDecoder().decode(wire).messageBytes as unknown as Uint8Array;

export function receiptFor(wireB64: string): string | null {
  const s = secret();
  if (!s) return null;
  return createHmac("sha256", s).update(messageBytes(Buffer.from(wireB64, "base64"))).digest("hex");
}

export function checkRelay(signedB64: string, receipt: unknown): { ok: true } | { ok: false; error: string } {
  let wire: Uint8Array;
  try {
    wire = Buffer.from(signedB64, "base64");
  } catch {
    return { ok: false, error: "That is not a transaction." };
  }
  const d = decodeBurial(wire);
  if (!d.ok) return { ok: false, error: "This is not a Morgue burial transaction: " + d.problems[0] };
  const s = secret();
  // fail closed in production: without a secret there is nothing to prove Morgue built the transaction
  if (!s && process.env.NODE_ENV === "production") return { ok: false, error: "The relay is not configured on this deployment." };
  if (s) {
    const want = receiptFor(signedB64);
    const got = typeof receipt === "string" ? receipt : "";
    if (!want || got.length !== want.length || !timingSafeEqual(Buffer.from(got), Buffer.from(want))) return { ok: false, error: "Morgue did not build this transaction (or it is too old). Prepare the burial again." };
  }
  return { ok: true };
}

const hits = new Map<string, number[]>();
/** Best-effort per-instance limiter: n calls per minute per client. */
export function limited(req: Request, key: string, n: number): boolean {
  const ip = (req.headers.get("x-forwarded-for") || "local").split(",")[0].trim();
  const k = key + ":" + ip;
  const now = Date.now();
  const list = (hits.get(k) ?? []).filter((t) => now - t < 60_000);
  if (list.length >= n) {
    hits.set(k, list);
    return true;
  }
  list.push(now);
  hits.set(k, list);
  if (hits.size > 5000) hits.delete(hits.keys().next().value!);
  return false;
}
