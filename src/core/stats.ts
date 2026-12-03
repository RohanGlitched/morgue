/** Small statistics helpers shared by the report and the validation scorer. Pure. */

export interface CI {
  value: number;
  lo: number;
  hi: number;
  n: number;
}

/** Wilson score interval for k successes in n trials, 95% by default. */
export function wilson(k: number, n: number, z = 1.959964): CI {
  if (n <= 0) return { value: NaN, lo: NaN, hi: NaN, n: 0 };
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d;
  const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return { value: p, lo: Math.max(0, c - h), hi: Math.min(1, c + h), n };
}

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Cohen's kappa between two label lists. NaN when expected agreement is 1. */
export function kappa(a: string[], b: string[]): number {
  const n = a.length;
  if (!n) return NaN;
  const cats = [...new Set([...a, ...b])];
  let po = 0;
  for (let i = 0; i < n; i++) if (a[i] === b[i]) po++;
  po /= n;
  let pe = 0;
  for (const c of cats) pe += (a.filter((x) => x === c).length / n) * (b.filter((x) => x === c).length / n);
  return pe >= 1 ? NaN : (po - pe) / (1 - pe);
}

/** Kappa with a percentile bootstrap interval over cases. With very small n the interval is wide or undefined; callers say so. */
export function kappaCI(a: string[], b: string[], B = 2000, seed = 11): { value: number; lo: number | null; hi: number | null; n: number } {
  const n = a.length;
  const value = kappa(a, b);
  if (n < 2) return { value, lo: null, hi: null, n };
  const r = rng(seed);
  const s: number[] = [];
  for (let i = 0; i < B; i++) {
    const ia = Array.from({ length: n }, () => Math.floor(r() * n));
    const k = kappa(ia.map((j) => a[j]), ia.map((j) => b[j]));
    if (Number.isFinite(k)) s.push(k);
  }
  s.sort((x, y) => x - y);
  if (s.length < B / 2) return { value, lo: null, hi: null, n };
  return { value, lo: s[Math.floor(0.025 * s.length)], hi: s[Math.floor(0.975 * s.length)], n };
}

export function quantile(sorted: number[], q: number) {
  if (!sorted.length) return NaN;
  const i = (sorted.length - 1) * q;
  const lo = Math.floor(i),
    hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}
