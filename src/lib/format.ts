const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function date(t: number | null | undefined): string {
  if (t == null) return "—";
  const d = new Date(t * 1000);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
export function monthYear(t: number): string {
  const d = new Date(t * 1000);
  return `${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
export function dateTime(t: number | null | undefined): string {
  if (t == null) return "—";
  const d = new Date(t * 1000);
  return `${date(t)}, ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")} UTC`;
}
export function usd(n: number | null | undefined, opts: { compact?: boolean } = {}): string {
  if (n == null || !Number.isFinite(n)) return "—";
  const neg = n < 0;
  const a = Math.abs(n);
  let s: string;
  if (opts.compact && a >= 1e6) s = `$${(a / 1e6).toFixed(a >= 1e7 ? 0 : 1)}M`;
  else if (opts.compact && a >= 1e4) s = `$${Math.round(a / 1e3)}k`;
  else s = `$${Math.round(a).toLocaleString("en-US")}`;
  return neg ? `−${s}` : s;
}
export function price(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  if (n >= 1) return `$${n.toFixed(2)}`;
  const digits = Math.max(2, -Math.floor(Math.log10(n)) + 2);
  return `$${n.toFixed(Math.min(digits, 12))}`;
}
export function pct(x: number | null | undefined, digits = 0): string {
  if (x == null || !Number.isFinite(x)) return "—";
  const v = x * 100;
  // A small non-zero share must never read as "0%".
  if (v > 0 && Number(v.toFixed(digits)) === 0) return v < 0.1 ? "under 0.1%" : `${v.toFixed(1)}%`;
  return `${v.toFixed(digits)}%`;
}
export function int(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return Math.round(n).toLocaleString("en-US");
}
export function short(a: string | null | undefined, n = 4): string {
  if (!a) return "—";
  return a.length <= n * 2 + 1 ? a : `${a.slice(0, n)}…${a.slice(-n)}`;
}
export function duration(min: number | null | undefined): string {
  if (min == null || !Number.isFinite(min)) return "—";
  if (min < 1) return "under a minute";
  if (min < 90) return `${Math.round(min)} minute${Math.round(min) === 1 ? "" : "s"}`;
  if (min < 48 * 60) return `${(min / 60).toFixed(min < 600 ? 1 : 0)} hours`;
  return `${Math.round(min / 1440)} days`;
}
export function age(hours: number | null | undefined): string {
  if (hours == null) return "—";
  return duration(hours * 60);
}
export const solscan = (kind: "account" | "tx" | "token", id: string, cluster?: string) =>
  `https://solscan.io/${kind}/${id}${cluster && cluster !== "mainnet-beta" ? `?cluster=${cluster}` : ""}`;
