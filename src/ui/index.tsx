import Link from "next/link";
import type { ReactNode, InputHTMLAttributes } from "react";
import { BAND_OF, CAUSE_LABEL, colorVar } from "./causes";
import type { VerdictCode } from "@/core/causes";
import { pct, range, int } from "./fmt";

type BtnProps = { href?: string; variant?: "primary" | "alt" | "ghost"; small?: boolean; children: ReactNode; className?: string; type?: "button" | "submit"; external?: boolean };
export function Button({ href, variant = "primary", small, children, className = "", type = "button", external }: BtnProps) {
  const cls = `btn ${variant === "primary" ? "" : variant} ${small ? "small-btn" : ""} ${className}`.trim();
  if (!href) return <button type={type} className={cls}>{children}</button>;
  return external ? <a className={cls} href={href} target="_blank" rel="noopener">{children}</a> : <Link className={cls} href={href}>{children}</Link>;
}
export function Field({ label, hint, error, id, ...rest }: { label: string; hint?: string; error?: string; id: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-describedby={hint ? id + "-h" : undefined} aria-invalid={error ? true : undefined} {...rest} />
      {hint && <span className="hint" id={id + "-h"}>{hint}</span>}
      {error && <span className="err" role="alert">{error}</span>}
    </div>
  );
}
export function Chip({ href, children, pressed, onClick }: { href?: string; children: ReactNode; pressed?: boolean; onClick?: () => void }) {
  if (href) return <Link className="chip" href={href}>{children}</Link>;
  return <button type="button" className="chip" aria-pressed={pressed} onClick={onClick}>{children}</button>;
}
export function Card({ children, className = "", tone }: { children: ReactNode; className?: string; tone?: "sunk" | "flat" }) {
  return <div className={`card ${tone ?? ""} ${className}`.trim()}>{children}</div>;
}
export const Sheet = Card;
export function Stat({ value, label, ci, n }: { value: ReactNode; label: ReactNode; ci?: string; n?: number }) {
  return (
    <div className="stat">
      <b>{value}</b><span className="st-l">{label}</span>
      {(ci || n != null) && <span className="st-ci">{ci}{ci && n != null ? " · " : ""}{n != null ? `n = ${n}` : ""}</span>}
    </div>
  );
}
export function CauseBadge({ code, long }: { code: VerdictCode; long?: boolean }) {
  const b = BAND_OF[code];
  return <span className={"cause" + (code === "U" ? " hollow" : "")} style={{ ["--cc" as string]: colorVar(b.k) }}><i />{long ? CAUSE_LABEL[code] : b.name}</span>;
}
export function ProbabilityBar({ rows }: { rows: { code: VerdictCode; p: number }[] }) {
  return (
    <div className="prob">
      {rows.map((r) => (
        <div className="row" key={r.code}>
          <span>{BAND_OF[r.code].name}</span>
          <span className="bar" style={{ ["--cc" as string]: colorVar(BAND_OF[r.code].k) }}><i style={{ width: `${Math.max(1, r.p * 100)}%` }} /></span>
          <span className="pv">{Math.round(r.p * 100)}%</span>
        </div>
      ))}
    </div>
  );
}
/** One share with its 95% interval whisker. max is the axis maximum in the same unit (0..1). */
export function ShareRow({ label, sub, v, lo, hi, max, color, n }: { label: ReactNode; sub?: ReactNode; v: number; lo?: number; hi?: number; max: number; color?: string; n?: number }) {
  return (
    <div className="brow">
      <div className="lab">{label}{sub && <small>{sub}</small>}</div>
      <div className="tr" aria-hidden="true">
        <div className="fill" style={{ width: `${(v / max) * 100}%`, ["--cc" as string]: color }} />
        {lo != null && hi != null && <div className="wh" style={{ left: `${(lo / max) * 100}%`, width: `${((hi - lo) / max) * 100}%` }} />}
      </div>
      <div className="val">{pct(v)}{lo != null && hi != null && <small>{range(lo, hi)}</small>}{n != null && <small>n={int(n)}</small>}</div>
    </div>
  );
}
export function Pending({ children, what }: { children: ReactNode; what?: string }) {
  return <div className="pending" role="note"><span className="tag">Pending</span><div>{what && <b>{what}. </b>}{children}</div></div>;
}
export function SectionHead({ title, lead, eyebrow }: { title: string; lead?: ReactNode; eyebrow?: string }) {
  return <div className="s-head">{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h2>{title}</h2>{lead && <p>{lead}</p>}</div>;
}
export function Attribution({ children }: { children?: ReactNode }) {
  return <p className="attribution">{children}, via the <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener">Coingecko API</a>.</p>;
}
export { Nav } from "./Nav";
export { Footer } from "./Footer";
export { ThemeToggle } from "./ThemeToggle";
export { ScrollTop } from "./ScrollTop";
export { CopyButton } from "./CopyButton";
export { Logo } from "./Logo";
