import { withhold } from "@/core/display";
export { withhold };
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const d = (ts: number, y = true) => { const x = new Date(ts * 1000); return `${x.getUTCDate()} ${MON[x.getUTCMonth()]}${y ? " " + x.getUTCFullYear() : ""}`; };
export const dtu = (ts: number) => { const x = new Date(ts * 1000); return `${d(ts)}, ${String(x.getUTCHours()).padStart(2, "0")}:${String(x.getUTCMinutes()).padStart(2, "0")} UTC`; };
export const usd = (n: number) => "$" + Math.round(n).toLocaleString("en-US");
export const usdc = (n: number) => (n >= 1e6 ? "$" + parseFloat((n / 1e6).toFixed(2)) + "M" : n >= 1e4 ? "$" + Math.round(n / 1e3) + "k" : usd(n));
export const pct = (v: number, dp = 1) => {
  const x = v * 100;
  // A small non-zero share must never read as "0%".
  if (x > 0 && Number(x.toFixed(dp)) === 0) return x < 0.1 ? "under 0.1%" : x.toFixed(1) + "%";
  return x.toFixed(dp) + "%";
};
export const range = (lo: number, hi: number, dp = 1) => `${(lo * 100).toFixed(dp)} to ${(hi * 100).toFixed(dp)}%`;
export const ageTxt = (h: number) => (h < 1 ? Math.round(h * 60) + " minutes" : h < 48 ? (h < 10 ? h.toFixed(1) : Math.round(h)) + " hours" : (h / 24 < 10 ? (h / 24).toFixed(1) : Math.round(h / 24)) + " days");
export const minTxt = (m: number) => (m < 90 ? Math.round(m) + " minutes" : m < 2880 ? (m / 60).toFixed(m < 600 ? 1 : 0) + " hours" : Math.round(m / 1440) + " days");
export const int = (n: number) => Math.round(n).toLocaleString("en-US");
