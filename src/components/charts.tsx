import type { ReactNode } from "react";
import { BANDS, colorVar } from "@/ui/causes";
import { ageTxt } from "@/ui/fmt";

/** Round a maximum up to a tidy axis maximum and return ticks (including 0). */
export function niceAxis(max: number, steps = 4) {
  const raw = Math.max(1, max) / steps;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / mag;
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * mag;
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let t = 0; t <= top + 1e-9; t += step) ticks.push(Math.round(t * 1000) / 1000);
  return { top, ticks };
}

export interface Bar { v: number; key: string | number; tone?: "hi" | "dim"; title?: string }
/** Bar chart with a labelled y-axis, gridlines, optional reference line and shaded x ranges. Pure HTML and CSS so the text keeps its real size on a phone. */
export function BarChart({ bars, label, height = 160, refLine, bands, xLabels, unit }: {
  bars: Bar[]; label: string; height?: number; refLine?: { v: number; text: string };
  bands?: { from: number; to: number; text: string }[]; xLabels?: ReactNode; unit?: string;
}) {
  const { top, ticks } = niceAxis(Math.max(...bars.map((b) => b.v), refLine?.v ?? 0, 1));
  const N = bars.length;
  return (
    <figure className="ch" aria-label={label}>
      <div className="ch-y" style={{ height }} aria-hidden="true">{ticks.map((t) => <span key={t} style={{ bottom: `${(t / top) * 100}%` }}>{t}</span>)}</div>
      <div className="ch-plot" style={{ height }} role="img" aria-label={label}>
        {ticks.map((t) => <i key={t} className="gl" style={{ bottom: `${(t / top) * 100}%` }} />)}
        {bands?.map((b, i) => <div key={i} className={"ch-band" + (b.to >= N ? " r" : "")} style={{ left: `${(b.from / N) * 100}%`, width: `${((b.to - b.from) / N) * 100}%` }}><span>{b.text}</span></div>)}
        <div className="ch-bars" style={{ gridTemplateColumns: `repeat(${N}, minmax(0, 1fr))` }}>
          {bars.map((b) => <div key={b.key} className={b.tone ?? ""} style={{ height: `${(b.v / top) * 100}%` }} title={b.title ?? `${b.v}${unit ? " " + unit : ""}`} />)}
        </div>
        {refLine && <div className="ch-ref" style={{ bottom: `${(refLine.v / top) * 100}%` }}><span>{refLine.text}</span></div>}
      </div>
      {xLabels && <div className="ch-x">{xLabels}</div>}
    </figure>
  );
}

interface LifeCase { code: string; h: number }
const FAMILIES = BANDS.filter((b) => b.k !== "U");
const XT = [[0.25, "15 min"], [1, "1 hour"], [6, "6 hours"], [24, "1 day"], [168, "1 week"], [720, "30 days"]] as const;
const X0 = Math.log(0.1), X1 = Math.log(1500);
const xp = (h: number) => ((Math.log(Math.max(0.1, Math.min(1500, h))) - X0) / (X1 - X0)) * 100;

/** Lifeline view: for each cause, the share of its tokens already dead by a given age (log time from the pool's creation). */
export function Lifelines({ cases }: { cases: LifeCase[] }) {
  const groups = FAMILIES.map((b) => ({ b, hs: cases.filter((c) => b.codes.includes(c.code as any)).map((c) => c.h).sort((a, c) => a - c) })).filter((g) => g.hs.length >= 5);
  const pts = (hs: number[]) => {
    const n = hs.length; const out: string[] = [`${xp(0.1)},100`];
    const grid = Array.from({ length: 90 }, (_, i) => Math.exp(X0 + ((X1 - X0) * i) / 89));
    let j = 0; for (const g of grid) { while (j < n && hs[j] <= g) j++; out.push(`${xp(g).toFixed(2)},${(100 - (j / n) * 100).toFixed(2)}`); }
    return out.join(" ");
  };
  const med = (hs: number[]) => hs[Math.floor(hs.length / 2)];
  const yT = [0, 25, 50, 75, 100];
  return (
    <figure className="ch ll" aria-label="Share of each cause's tokens dead by age">
      <div className="ch-y" style={{ height: 260 }} aria-hidden="true">{yT.map((t) => <span key={t} style={{ bottom: `${t}%` }}>{t}%</span>)}</div>
      <div className="ch-plot" style={{ height: 260 }} role="img" aria-label={`Lifelines. ${groups.map((g) => `${g.b.name}: median ${ageTxt(med(g.hs))}`).join("; ")}.`}>
        {yT.map((t) => <i key={t} className="gl" style={{ bottom: `${t}%` }} />)}
        {XT.map(([h]) => <i key={h} className="gl v" style={{ left: `${xp(h)}%` }} />)}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {groups.map((g) => <polyline key={g.b.k} points={pts(g.hs)} fill="none" stroke={colorVar(g.b.k)} strokeWidth="2.4" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />)}
        </svg>
        {groups.map((g) => <span key={g.b.k} className="ll-dot" style={{ left: `${xp(med(g.hs))}%`, bottom: "50%", background: colorVar(g.b.k) }} title={`${g.b.name}: half dead by ${ageTxt(med(g.hs))}`} />)}
      </div>
      <div className="ch-x ll-x" aria-hidden="true">{XT.map(([h, t]) => <span key={h} style={{ left: `${xp(h)}%` }}>{t}</span>)}</div>
      <ul className="ll-key">{groups.map((g) => <li key={g.b.k}><i style={{ background: colorVar(g.b.k) }} /><b>{g.b.name}</b> <span className="faint">half dead by {ageTxt(med(g.hs))}, n = {g.hs.length}</span></li>)}</ul>
    </figure>
  );
}
