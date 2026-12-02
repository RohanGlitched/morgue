import "./charts.css";
import { CAUSES, type VerdictCode } from "@/core/causes";
import type { Interval } from "@/core/report";
import type { IndexEntry } from "@/core/types";
import { date } from "@/lib/format";

export const causeVar = (code: VerdictCode | string) => (code === "U" ? "var(--c-U)" : `var(--c-${code === "W1" || code === "W2" ? "W" : code})`);
const p1 = (x: number) => `${(x * 100).toFixed(1)}%`;

export function Swatch({ code }: { code: VerdictCode }) {
  return <span className={`swatch${code === "U" ? " hatch" : ""}`} style={code === "U" ? undefined : { background: causeVar(code) }} aria-hidden="true" />;
}

/** Figure: cause fractions with 95% bootstrap intervals. */
export function CsmfBars({ csmf, order }: { csmf: Record<VerdictCode, Interval>; order: VerdictCode[] }) {
  const max = Math.max(0.05, ...order.map((k) => csmf[k].hi));
  const scale = (x: number) => `${(x / max) * 100}%`;
  return (
    <div className="hbars" role="table" aria-label="Cause fractions with 95% intervals">
      {order.map((k) => {
        const v = csmf[k];
        return (
          <div key={k} role="row" style={{ display: "contents" }}>
            <span className="lab" role="cell">
              <b>{k}</b>
              {CAUSES[k].short}
            </span>
            <span className="track" role="cell" title={`${CAUSES[k].short}: ${p1(v.value)} (95% interval ${p1(v.lo)} to ${p1(v.hi)})`}>
              <span className={`bar${k === "U" ? " hatch" : ""}`} style={{ width: scale(v.value), background: k === "U" ? undefined : causeVar(k) }} />
              <span className="ci" style={{ left: scale(v.lo), width: `calc(${scale(v.hi)} - ${scale(v.lo)})` }} />
            </span>
            <span className="val" role="cell">
              {p1(v.value)} <small>({p1(v.lo)}–{p1(v.hi)})</small>
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function Legend({ codes }: { codes: VerdictCode[] }) {
  return (
    <ul className="legend" aria-label="Legend">
      {codes.map((k) => (
        <li key={k}>
          <Swatch code={k} />
          {k} {CAUSES[k].short}
        </li>
      ))}
    </ul>
  );
}

export function StackRow({ label, n, csmf, order }: { label: string; n: number; csmf: Record<VerdictCode, Interval>; order: VerdictCode[] }) {
  return (
    <div className="stack-row">
      <span style={{ fontSize: 15 }}>
        <b>{label}</b> <span className="muted">n = {n}</span>
      </span>
      <span className="stack" role="img" aria-label={`${label}: ${order.map((k) => `${k} ${p1(csmf[k].value)}`).join(", ")}`}>
        {order
          .filter((k) => csmf[k].value > 0.001)
          .map((k) => (
            <span
              key={k}
              className={k === "U" ? "hatch" : undefined}
              style={{ flexGrow: csmf[k].value, flexBasis: 0, background: k === "U" ? undefined : causeVar(k) }}
              title={`${CAUSES[k].short}: ${p1(csmf[k].value)} (95% interval ${p1(csmf[k].lo)}–${p1(csmf[k].hi)})`}
            />
          ))}
      </span>
    </div>
  );
}

export function HourColumns({ hours }: { hours: number[] }) {
  const total = hours.reduce((a, b) => a + b, 0);
  const max = Math.max(1, ...hours);
  const base = total / 24;
  return (
    <div>
      <div className="cols-chart" role="img" aria-label={`Deaths by hour of death, UTC. Uniform baseline ${base.toFixed(1)} per hour.`}>
        {hours.map((h, i) => (
          <span key={i} className="col" style={{ height: `${(h / max) * 100}%` }} title={`${String(i).padStart(2, "0")}:00 UTC: ${h} deaths`} />
        ))}
        <span className="base" style={{ bottom: `${(base / max) * 100}%` }} title={`Uniform baseline: ${base.toFixed(1)} per hour`} />
      </div>
      <div className="axis-row">
        <span>00:00</span>
        <span>06:00</span>
        <span>12:00</span>
        <span>18:00</span>
        <span>23:00 UTC</span>
      </div>
    </div>
  );
}

export function WeeklyColumns({ weekly, order }: { weekly: { week: number; deaths: number; byFamily: Record<string, number> }[]; order: string[] }) {
  const max = Math.max(1, ...weekly.map((w) => w.deaths));
  return (
    <div>
      <div className="cols-chart" role="img" aria-label="Deaths per week by cause family">
        {weekly.map((w) => (
          <span key={w.week} className="col stacked" style={{ height: `${(w.deaths / max) * 100}%` }} title={`Week of ${date(w.week)}: ${w.deaths} deaths`}>
            {order
              .filter((f) => w.byFamily[f])
              .map((f) => (
                <i key={f} className={f === "U" ? "hatch" : undefined} style={{ flexGrow: w.byFamily[f], background: f === "U" ? undefined : causeVar(f) }} />
              ))}
          </span>
        ))}
      </div>
      <div className="axis-row">
        <span>{weekly.length ? date(weekly[0].week) : ""}</span>
        <span>{weekly.length ? date(weekly[weekly.length - 1].week) : ""}</span>
      </div>
    </div>
  );
}

export function SolLine({ weekly }: { weekly: { week: number; sol: number | null }[] }) {
  const pts = weekly.filter((w) => w.sol != null) as { week: number; sol: number }[];
  if (pts.length < 2) return null;
  const lo = Math.min(...pts.map((p) => p.sol));
  const hi = Math.max(...pts.map((p) => p.sol));
  const x = (i: number) => (i / (weekly.length - 1)) * 1000;
  const y = (v: number) => 90 - ((v - lo) / Math.max(1e-9, hi - lo)) * 80;
  const d = weekly
    .map((w, i) => (w.sol == null ? null : `${x(i).toFixed(1)},${y(w.sol).toFixed(1)}`))
    .filter(Boolean)
    .join(" L");
  return (
    <div>
      <svg viewBox="0 0 1000 100" preserveAspectRatio="none" style={{ width: "100%", height: 80, display: "block" }} role="img" aria-label={`SOL weekly close, from $${pts[0].sol.toFixed(0)} to $${pts[pts.length - 1].sol.toFixed(0)}`}>
        <path d={`M${d}`} fill="none" stroke="var(--ink)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="axis-row">
        <span>SOL ${pts[0].sol.toFixed(0)}</span>
        <span>
          low ${lo.toFixed(0)}, high ${hi.toFixed(0)}
        </span>
        <span>${pts[pts.length - 1].sol.toFixed(0)}</span>
      </div>
    </div>
  );
}

/** Lexis diagram: calendar time on x, age on y (log-free, equal day scale), each life a 45° line. */
export function Lexis({ cases, from, to }: { cases: IndexEntry[]; from: number; to: number }) {
  const W = 1000,
    H = 360,
    L = 44,
    B = 28,
    Tp = 10,
    R = 10;
  const days = (to - from) / 86400;
  const x = (t: number) => L + ((t - from) / (to - from)) * (W - L - R);
  const ageScale = (W - L - R) / days; // equal scales: every life runs at 45 degrees
  const maxAgeDays = (H - B - Tp) / ageScale;
  const y = (ageDays: number) => H - B - Math.min(ageDays, maxAgeDays) * ageScale;
  const months: number[] = [];
  const d0 = new Date(from * 1000);
  for (let m = new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + 1, 1)); m.getTime() / 1000 < to; m = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1))) months.push(m.getTime() / 1000);
  const ageTicks = [0, 14, 30, 45, 60].filter((a) => a <= maxAgeDays);
  return (
    <svg className="lexis" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Lexis diagram of every death on record: each line runs from birth to death at 45 degrees, ending in a square in its cause colour.">
      {ageTicks.map((a) => (
        <g key={a}>
          <line x1={L} x2={W - R} y1={y(a)} y2={y(a)} stroke="var(--rule)" strokeWidth="1" />
          <text x={L - 6} y={y(a) + 4} fontSize="12" textAnchor="end">
            {a}d
          </text>
        </g>
      ))}
      {months.map((m) => (
        <g key={m}>
          <line x1={x(m)} x2={x(m)} y1={Tp} y2={H - B} stroke="var(--rule)" strokeWidth="1" />
          <text x={x(m) + 3} y={H - 10} fontSize="12">
            {new Date(m * 1000).toLocaleString("en-US", { month: "short", timeZone: "UTC" })}
          </text>
        </g>
      ))}
      {cases.map((c) => {
        const a = (c.diedAt - c.bornAt) / 86400;
        const x1 = x(c.bornAt),
          y1 = y(0);
        const x2 = x(Math.min(c.diedAt, c.bornAt + maxAgeDays * 86400)),
          y2 = y(a);
        const col = causeVar(c.code);
        return (
          <g key={c.caseNo} className="case" tabIndex={0}>
            <title>{`$${c.symbol}: born ${date(c.bornAt)}, died ${date(c.diedAt)} at ${a < 1 ? `${Math.round(a * 24)} h` : `${a.toFixed(0)} days`}. ${c.pending ? "Held for examination." : CAUSES[c.code].short + "."}`}</title>
            <line className="life" x1={x1} y1={y1} x2={x2} y2={y2} stroke={col} />
            {a <= maxAgeDays && <rect x={x2 - 2.5} y={y2 - 2.5} width="5" height="5" fill={c.code === "U" ? "var(--ink-2)" : col} />}
          </g>
        );
      })}
    </svg>
  );
}
