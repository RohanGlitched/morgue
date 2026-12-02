import { dateTime, price, usd } from "@/lib/format";

interface Mark {
  t: number;
  label: string;
  kind: "peak" | "death" | "grad" | "remove";
}

/** Close price on a log scale (memecoin prices span orders of magnitude) with volume columns underneath. */
export function PriceChart({ series, marks, title, height = 220 }: { series: [number, number, number][]; marks: Mark[]; title: string; height?: number }) {
  const pts = series.filter((p) => p[1] > 0);
  if (pts.length < 2) return <p className="muted">Not enough candles to draw this chart.</p>;
  const t0 = pts[0][0],
    t1 = pts[pts.length - 1][0];
  const lo = Math.log10(Math.min(...pts.map((p) => p[1])));
  const hi = Math.log10(Math.max(...pts.map((p) => p[1])));
  const span = Math.max(0.3, hi - lo);
  const X = (t: number) => ((t - t0) / Math.max(1, t1 - t0)) * 1000;
  const Y = (v: number) => 8 + (1 - (Math.log10(v) - lo) / span) * 184;
  const d = pts.map((p, i) => `${i ? "L" : "M"}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join("");
  const vmax = Math.max(1, ...pts.map((p) => p[2]));
  const inRange = marks.filter((m) => m.t >= t0 && m.t <= t1);
  const color = (k: Mark["kind"]) => (k === "death" ? "var(--stamp)" : k === "remove" ? "var(--c-W)" : k === "grad" ? "var(--c-E)" : "var(--ink)");
  return (
    <figure className="figure pchart">
      <div className="pchart-plot" style={{ height }}>
        <svg viewBox="0 0 1000 200" preserveAspectRatio="none" aria-hidden="true">
          {[0.25, 0.5, 0.75].map((g) => (
            <line key={g} x1="0" x2="1000" y1={8 + g * 184} y2={8 + g * 184} stroke="var(--rule)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          ))}
          {inRange.map((m, i) => (
            <line key={i} x1={X(m.t)} x2={X(m.t)} y1="0" y2="200" stroke={color(m.kind)} strokeWidth={m.kind === "remove" ? 1 : 1.5} strokeDasharray={m.kind === "grad" ? "4 3" : undefined} vectorEffect="non-scaling-stroke" />
          ))}
          <path d={d} fill="none" stroke="var(--ink)" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        </svg>
        <span className="pchart-y top">{price(10 ** hi)}</span>
        <span className="pchart-y bottom">{price(10 ** lo)}</span>
      </div>
      <div className="pchart-vol" aria-hidden="true">
        <svg viewBox="0 0 1000 40" preserveAspectRatio="none">
          {pts.map((p, i) => (
            <rect key={i} x={X(p[0])} y={40 - (p[2] / vmax) * 40} width={Math.max(1, 1000 / pts.length - 1)} height={(p[2] / vmax) * 40} fill="var(--steel)" />
          ))}
        </svg>
      </div>
      <div className="axis-row">
        <span>{dateTime(t0)}</span>
        <span>{dateTime(t1)}</span>
      </div>
      <ul className="pchart-keys">
        {inRange
          .filter((m) => m.kind !== "remove")
          .map((m, i) => (
            <li key={i}>
              <span className="swatch" style={{ background: color(m.kind) }} aria-hidden="true" />
              {m.label}: {dateTime(m.t)}
            </li>
          ))}
        {inRange.some((m) => m.kind === "remove") && (
          <li>
            <span className="swatch" style={{ background: color("remove") }} aria-hidden="true" />
            Liquidity removals ({inRange.filter((m) => m.kind === "remove").length})
          </li>
        )}
      </ul>
      <figcaption>
        {title}. Close price on a log scale; grey columns are volume (largest {usd(vmax)}).
      </figcaption>
    </figure>
  );
}
