import { BANDS, BAND_OF, colorVar } from "@/ui/causes";
import { int } from "@/ui/fmt";
import "../app/report/report.css";

interface LC { born: number; died: number; h: number; code: string }

const Y0 = Math.log(1), Y1 = Math.log(5000);
const YT: [number, string][] = [[1, "1 hour"], [6, "6 hours"], [24, "1 day"], [168, "1 week"], [720, "1 month"], [4320, "6 months"]];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Every case as a line from the day the pool opened to the day it died, height = age at death on a log scale. Server-rendered, no script. */
export function Lexis({ cases }: { cases: LC[] }) {
  const ok = cases.filter((c) => c.born && c.died && c.h > 0);
  if (ok.length < 20) return null;
  const t0 = Math.min(...ok.map((c) => c.born)), t1 = Math.max(...ok.map((c) => c.died));
  const X = (t: number) => ((t - t0) / (t1 - t0)) * 100;
  const Y = (h: number) => 100 - ((Math.log(Math.max(1, Math.min(5000, h))) - Y0) / (Y1 - Y0)) * 100;
  const fam = BANDS.map((b) => ({ b, cs: ok.filter((c) => (BAND_OF[c.code]?.k ?? "U") === b.k) })).filter((g) => g.cs.length);
  const ticks: { t: number; l: string }[] = [];
  const d0 = new Date(t0 * 1000); let y = d0.getUTCFullYear(), m = d0.getUTCMonth() + 1;
  for (;;) { if (m > 11) { m = 0; y++; } const t = Date.UTC(y, m, 1) / 1000; if (t > t1) break; ticks.push({ t, l: `${MON[m]} ${y}` }); m++; }
  const median = (a: number[]) => a.slice().sort((p, q) => p - q)[Math.floor(a.length / 2)];
  return (
    <figure className="ch ll lexis" aria-label="Every token as a line from pool opening to death">
      <div className="ch-y" style={{ height: 340 }} aria-hidden="true">{YT.map(([h, l]) => <span key={h} style={{ bottom: `${100 - Y(h)}%` }}>{l}</span>)}</div>
      <div className="ch-plot" style={{ height: 340 }} role="img" aria-label={`${int(ok.length)} tokens, each a line from the day its pool opened to the day it died. Height is age at death on a log scale. ${fam.map((g) => `${g.b.name}: ${int(g.cs.length)} tokens, median age ${median(g.cs.map((c) => c.h)).toFixed(0)} hours`).join("; ")}.`}>
        {YT.map(([h]) => <i key={h} className="gl" style={{ bottom: `${100 - Y(h)}%` }} />)}
        {ticks.map((t) => <i key={t.t} className="gl v" style={{ left: `${X(t.t)}%` }} />)}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {fam.map((g) => (
            <g key={g.b.k} stroke={colorVar(g.b.k)} fill="none" strokeLinecap="round" vectorEffect="non-scaling-stroke">
              <path d={g.cs.map((c) => `M${X(c.born).toFixed(2)} 100L${X(c.died).toFixed(2)} ${Y(c.h).toFixed(2)}`).join("")} strokeWidth="1" strokeOpacity={g.b.k === "U" ? 0.12 : 0.2} vectorEffect="non-scaling-stroke" />
              <path d={g.cs.map((c) => `M${X(c.died).toFixed(2)} ${Y(c.h).toFixed(2)}h0`).join("")} strokeWidth="3.4" strokeOpacity={g.b.k === "U" ? 0.4 : 0.75} vectorEffect="non-scaling-stroke" />
            </g>
          ))}
        </svg>
      </div>
      <div className="ch-x lexis-x" aria-hidden="true">{ticks.map((t) => <span key={t.t} style={{ left: `${X(t.t)}%` }}>{t.l}</span>)}</div>
      <ul className="ll-key">{fam.map((g) => <li key={g.b.k}><i style={{ background: colorVar(g.b.k) }} /><b>{g.b.name}</b> <span className="faint">{int(g.cs.length)} tokens, median {median(g.cs.map((c) => c.h)) < 48 ? `${median(g.cs.map((c) => c.h)).toFixed(0)} hours` : `${(median(g.cs.map((c) => c.h)) / 24).toFixed(0)} days`}</span></li>)}</ul>
    </figure>
  );
}
