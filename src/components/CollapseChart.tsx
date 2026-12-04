import { dateTime, price } from "@/lib/format";

interface Mark {
  t: number;
  label: string;
  kind: "peak" | "collapse" | "removal" | "grad";
}

const W = 1000;
const H = 260;
const PAD = { l: 8, r: 8, t: 16, b: 8 };

/** Price line on a log scale, with the collapse (and peak, graduation, removals) marked. Server-rendered SVG plus a data table. */
export function CollapseChart({ series, marks, title, id }: { series: [number, number, number][]; marks: Mark[]; title: string; id: string }) {
  const pts = series.filter((p) => p[1] > 0);
  if (pts.length < 2) return <p className="fx-help">Not enough candles to draw this chart. Coingecko returned {pts.length} usable price points for this window.</p>;
  const t0 = pts[0][0];
  const t1 = pts[pts.length - 1][0];
  const lo = Math.log10(Math.min(...pts.map((p) => p[1])));
  const hi = Math.log10(Math.max(...pts.map((p) => p[1])));
  const span = Math.max(0.3, hi - lo);
  const X = (t: number) => PAD.l + ((t - t0) / Math.max(1, t1 - t0)) * (W - PAD.l - PAD.r);
  const Y = (v: number) => PAD.t + (1 - (Math.log10(v) - lo) / span) * (H - PAD.t - PAD.b);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join("");
  const area = `${line}L${X(t1).toFixed(1)},${H - PAD.b}L${X(t0).toFixed(1)},${H - PAD.b}Z`;
  const inRange = marks.filter((m) => m.t >= t0 && m.t <= t1);
  const collapse = inRange.find((m) => m.kind === "collapse");
  const peakPrice = Math.max(...pts.map((p) => p[1]));
  const ninety = Math.log10(peakPrice * 0.1) > lo + 0.02 ? peakPrice * 0.1 : null;
  const caption = `${title}. Close price on a log scale from ${price(10 ** hi)} down to ${price(10 ** lo)}.`;
  return (
    <figure className="fx-chart">
      <div className="fx-chart-plot">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-labelledby={`${id}-t`}>
          <title id={`${id}-t`}>{caption}</title>
          {[0.25, 0.5, 0.75].map((g) => (
            <line key={g} className="fx-grid" x1={PAD.l} x2={W - PAD.r} y1={PAD.t + g * (H - PAD.t - PAD.b)} y2={PAD.t + g * (H - PAD.t - PAD.b)} vectorEffect="non-scaling-stroke" />
          ))}
          <path className="fx-area" d={area} />
          {inRange
            .filter((m) => m.kind !== "collapse")
            .map((m, i) => (
              <line key={i} className={`fx-mark fx-mark-${m.kind}`} x1={X(m.t)} x2={X(m.t)} y1={PAD.t} y2={H - PAD.b} vectorEffect="non-scaling-stroke" />
            ))}
          {ninety && <line className="fx-ref90" x1={PAD.l} x2={W - PAD.r} y1={Y(ninety)} y2={Y(ninety)} vectorEffect="non-scaling-stroke" />}
          <path className="fx-line" d={line} vectorEffect="non-scaling-stroke" />
          {collapse && <line className="fx-mark fx-mark-collapse" x1={X(collapse.t)} x2={X(collapse.t)} y1={PAD.t} y2={H - PAD.b} vectorEffect="non-scaling-stroke" />}
        </svg>
        {collapse && (
          (() => { const pct = (X(collapse.t) / W) * 100; return <span className={`fx-flag${pct > 80 ? " left" : ""}`} style={{ left: `${Math.min(98, Math.max(2, pct))}%` }}>Collapse</span>; })()
        )}
        {ninety && <span className="fx-y fx-y90" style={{ top: `calc(${((Y(ninety!) / H) * 100).toFixed(1)}% - 20px)`, left: "auto", right: 10 }}>90% below the peak, {price(ninety)}</span>}
        <span className="fx-y fx-y-top">{price(10 ** hi)}</span>
        <span className="fx-y fx-y-bot">{price(10 ** lo)}</span>
      </div>
      <div className="fx-axis">
        <span>{dateTime(t0)}</span>
        <span>{dateTime(t1)}</span>
      </div>
      <ul className="fx-keys">
        {inRange
          .filter((m) => m.kind !== "removal")
          .map((m, i) => (
            <li key={i}>
              <span className={`fx-sw fx-sw-${m.kind}`} aria-hidden="true" />
              {m.label}: {dateTime(m.t)}
            </li>
          ))}
        {inRange.some((m) => m.kind === "removal") && (
          <li>
            <span className="fx-sw fx-sw-removal" aria-hidden="true" />
            Liquidity removals ({inRange.filter((m) => m.kind === "removal").length})
          </li>
        )}
      </ul>
      <figcaption>{caption}</figcaption>
      <details className="fx-details">
        <summary>View the prices as a table</summary>
        <div className="tablewrap" tabIndex={0}>
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Time (UTC)</th>
                <th scope="col" className="r">
                  Close
                </th>
              </tr>
            </thead>
            <tbody>
              {pts.slice(-120).map((p) => (
                <tr key={p[0]}>
                  <td>{dateTime(p[0])}</td>
                  <td className="r num">{price(p[1])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pts.length > 120 && <p className="fx-help">The last 120 of {pts.length} points.</p>}
      </details>
    </figure>
  );
}
