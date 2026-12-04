"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CAUSES, CAUSE_ORDER, MECHANISMS, ORIGINS, type Origin } from "@/core/causes";
import type { IndexEntry } from "@/core/types";
import { withhold } from "@/core/display";
import { causeColor, causeLabel } from "@/lib/cause";
import { date, pct, usd } from "@/lib/format";
import "./flows.css";

type Sort = "died-desc" | "died-asc" | "profit-desc" | "p-desc";
const SORTS: [Sort, string][] = [
  ["died-desc", "Newest deaths first"],
  ["died-asc", "Oldest deaths first"],
  ["profit-desc", "Most profit taken first"],
  ["p-desc", "Highest rule score first"],
];
const PROFIT: [string, string, number][] = [
  ["any", "Any amount", 0],
  ["10k", "$10,000 or more", 1e4],
  ["100k", "$100,000 or more", 1e5],
  ["1m", "$1,000,000 or more", 1e6],
];
const PAGE = 50;
const monthKey = (t: number) => new Date(t * 1000).toISOString().slice(0, 7);
const monthName = (k: string) => new Date(k + "-15T00:00:00Z").toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

type Row = Omit<IndexEntry, "posterior"> & { posterior?: IndexEntry["posterior"] };
export interface Facets { counts: Record<string, number>; months: string[]; total: number }
const lean = (c: any): Row => { const { posterior: _p, ...rest } = c; return { ...rest, symbol: withhold(rest.symbol), name: withhold(rest.name) }; };

/** The first rows come from the server so the page paints complete; the rest are fetched from the API after load. */
export function CasesExplorer({ initial, facets, rules, snapshotAt }: { initial: Row[]; facets: Facets; rules: string; snapshotAt: number | null }) {
  const [all, setAll] = useState<Row[] | null>(null);
  const [failed, setFailed] = useState(false);
  const cases = (all ?? initial) as IndexEntry[];
  const ready = all != null;
  const [q, setQ] = useState("");
  const [cause, setCause] = useState("all");
  const [origin, setOrigin] = useState("all");
  const [month, setMonth] = useState("all");
  const [profit, setProfit] = useState("any");
  const [sort, setSort] = useState<Sort>("profit-desc");
  const [hydrated, setHydrated] = useState(false);
  const [shown, setShown] = useState(PAGE);

  // read the filters from the address once, after the server-rendered page is on screen
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    setQ(sp.get("q") ?? ""); setCause(sp.get("cause") ?? "all"); setOrigin(sp.get("origin") ?? "all");
    setMonth(sp.get("month") ?? "all"); setProfit(sp.get("profit") ?? "any"); setSort((sp.get("sort") as Sort) || "profit-desc");
    setHydrated(true);
  }, []);
  // fetch the whole register once, in pages of 200
  useEffect(() => {
    let dead = false;
    const run = async () => {
      try {
        const cursors = Array.from({ length: Math.ceil(facets.total / 200) }, (_, i) => i * 200);
        const pages = await Promise.all(cursors.map((c) => fetch(`/api/v1/cases?limit=200&cursor=${c}&sort=-died`).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })));
        if (!dead) setAll(pages.flatMap((p) => p.cases).map(lean));
      } catch { if (!dead) setFailed(true); }
    };
    const ric = (window as any).requestIdleCallback as undefined | ((f: () => void, o?: { timeout: number }) => number);
    const t = ric ? ric(run, { timeout: 1200 }) : window.setTimeout(run, 400);
    return () => { dead = true; if (ric) (window as any).cancelIdleCallback?.(t); else clearTimeout(t); };
  }, [facets.total]);
  useEffect(() => {
    if (!hydrated) return;
    const p = new URLSearchParams();
    if (q.trim()) p.set("q", q.trim());
    if (cause !== "all") p.set("cause", cause);
    if (origin !== "all") p.set("origin", origin);
    if (month !== "all") p.set("month", month);
    if (profit !== "any") p.set("profit", profit);
    if (sort !== "profit-desc") p.set("sort", sort);
    const s = p.toString();
    window.history.replaceState(null, "", s ? `${window.location.pathname}?${s}` : window.location.pathname);
    setShown(PAGE);
  }, [q, cause, origin, month, profit, sort, hydrated]);

  const months = facets.months;
  const counts = facets.counts;

  const rows = useMemo(() => {
    const needle = q.trim().replace(/^\$/, "").toLowerCase();
    const min = PROFIT.find((x) => x[0] === profit)?.[2] ?? 0;
    const f = cases.filter((c) => {
      if (needle && !(c.symbol.toLowerCase().includes(needle) || c.name.toLowerCase().includes(needle) || c.caseNo.includes(needle) || c.mint.toLowerCase().startsWith(needle))) return false;
      if (cause !== "all") {
        const eff = c.status === "undetermined" || c.pending ? "U" : c.code;
        if (eff !== cause) return false;
      }
      if (origin !== "all" && c.origin !== origin) return false;
      if (month !== "all" && monthKey(c.diedAt) !== month) return false;
      if (c.profit < min) return false;
      return true;
    });
    const by: Record<Sort, (a: IndexEntry, b: IndexEntry) => number> = {
      "died-desc": (a, b) => b.diedAt - a.diedAt,
      "died-asc": (a, b) => a.diedAt - b.diedAt,
      "profit-desc": (a, b) => b.profit - a.profit,
      "p-desc": (a, b) => (b.p ?? -1) - (a.p ?? -1),
    };
    return f.sort(by[sort]);
  }, [cases, q, cause, origin, month, profit, sort]);

  const total = all ? all.length : facets.total;
  const filtered = q.trim() || cause !== "all" || origin !== "all" || month !== "all" || profit !== "any";
  const clear = () => {
    setQ("");
    setCause("all");
    setOrigin("all");
    setMonth("all");
    setProfit("any");
  };
  const list = rows.slice(0, shown);

  return (
    <section className="fx-explorer" aria-label="Case index">
      <form className="fx-filters" role="search" onSubmit={(e) => e.preventDefault()}>
        <div className="fx-fcell fx-grow">
          <label className="fx-label" htmlFor="cx-q">
            Search
          </label>
          <input id="cx-q" type="search" className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ticker, name, case number or start of a mint" autoComplete="off" spellCheck={false} />
        </div>
        <div className="fx-fcell">
          <label className="fx-label" htmlFor="cx-cause">
            Cause
          </label>
          <select id="cx-cause" className="input" value={cause} onChange={(e) => setCause(e.target.value)}>
            <option value="all">All causes ({total})</option>
            {CAUSE_ORDER.filter((k) => counts[k]).map((k) => (
              <option key={k} value={k}>
                {CAUSES[k].short} ({counts[k]})
              </option>
            ))}
          </select>
        </div>
        <div className="fx-fcell">
          <label className="fx-label" htmlFor="cx-origin">
            Origin
          </label>
          <select id="cx-origin" className="input" value={origin} onChange={(e) => setOrigin(e.target.value)}>
            <option value="all">All origins</option>
            {(Object.keys(ORIGINS) as Origin[]).map((k) => (
              <option key={k} value={k}>
                {ORIGINS[k].name}
              </option>
            ))}
          </select>
        </div>
        <div className="fx-fcell">
          <label className="fx-label" htmlFor="cx-month">
            Month of death
          </label>
          <select id="cx-month" className="input" value={month} onChange={(e) => setMonth(e.target.value)}>
            <option value="all">Any month</option>
            {months.map((m) => (
              <option key={m} value={m}>
                {monthName(m)}
              </option>
            ))}
          </select>
        </div>
        <div className="fx-fcell">
          <label className="fx-label" htmlFor="cx-profit">
            Profit taken
          </label>
          <select id="cx-profit" className="input" value={profit} onChange={(e) => setProfit(e.target.value)}>
            {PROFIT.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <div className="fx-fcell">
          <label className="fx-label" htmlFor="cx-sort">
            Sort
          </label>
          <select id="cx-sort" className="input" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            {SORTS.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </div>
      </form>

      <p className="fx-count" role="status" aria-live="polite">
        {!ready && filtered ? `Loading all ${total} cases…` : rows.length === total ? `${total} cases` : `${rows.length} of ${total} cases`}
        {filtered && (
          <>
            {" "}
            <button type="button" className="fx-link" onClick={clear}>
              Clear filters
            </button>
          </>
        )}
      </p>

      {!ready && filtered && !failed ? (
        <div className="fx-empty" role="status"><h2>Loading the register…</h2><p>Filters apply to every case, so we are fetching the full list of {total}. This takes a moment.</p></div>
      ) : cases.length === 0 ? (
        <div className="fx-empty">
          <h2>The register is empty</h2>
          <p>The case files could not be loaded just now. Try again in a minute; nothing on this page was lost.</p>
        </div>
      ) : rows.length === 0 ? (
        <div className="fx-empty">
          <h2>No case matches</h2>
          <p>Nothing in the register fits those filters. Loosen one of them, or paste a mint into the lookup below: a token we have not examined has no case file yet.</p>
          <button type="button" className="btn" onClick={clear}>
            Clear filters
          </button>
        </div>
      ) : (
        <>
          <div className="tablewrap fx-desktop">
            <table className="table">
              <caption className="fx-sr">Dead Solana tokens in the register</caption>
              <thead>
                <tr>
                  <th scope="col">Token</th>
                  <th scope="col">Cause of death</th>
                  <th scope="col" className="r">
                    Rule score
                  </th>
                  <th scope="col">Origin</th>
                  <th scope="col">Died</th>
                  <th scope="col" className="r">
                    Profit taken
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.map((c) => (
                  <tr key={c.mint}>
                    <th scope="row">
                      <Link href={`/case/${c.mint}`} className="fx-rowlink">
                        <span className="fx-tk">${c.symbol}</span>
                        <span className="fx-sub">Case {c.caseNo}</span>
                      </Link>
                    </th>
                    <td>
                      <span className="fx-cause" style={{ ["--cause" as any]: causeColor(c.status === "undetermined" ? "U" : c.code) }}>
                        {causeLabel(c)}
                      </span>
                    </td>
                    <td className="r num">{c.status === "undetermined" || c.pending || c.p == null ? "—" : c.code === "S" || c.code === "F" ? "pattern" : pct(c.p)}</td>
                    <td>{ORIGINS[c.origin].name}</td>
                    <td className="num">{date(c.diedAt)}</td>
                    <td className="r num">{usd(c.profit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="fx-cards fx-mobile">
            {list.map((c) => (
              <li key={c.mint}>
                <Link href={`/case/${c.mint}`} className="fx-card" style={{ ["--cause" as any]: causeColor(c.status === "undetermined" ? "U" : c.code) }}>
                  <span className="fx-card-top">
                    <span className="fx-tk">${c.symbol}</span>
                    <span className="fx-sub">Case {c.caseNo}</span>
                  </span>
                  <span className="fx-cause">{causeLabel(c)}</span>
                  <span className="fx-card-grid">
                    <span>
                      <span className="fx-k">Died</span>
                      {date(c.diedAt)}
                    </span>
                    <span>
                      <span className="fx-k">Profit taken</span>
                      {usd(c.profit)}
                    </span>
                    <span>
                      <span className="fx-k">Origin</span>
                      {ORIGINS[c.origin].name}
                    </span>
                    <span>
                      <span className="fx-k">How it fell</span>
                      {MECHANISMS[c.mechanism].name}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {!ready && !failed && <p className="fx-help" role="status">Showing the latest {initial.length}. Loading the other {total - initial.length}…</p>}
          {failed && <p className="fx-help" role="alert">The rest of the register could not be loaded. Showing the latest {initial.length}; reload to try again.</p>}
          {rows.length > shown && (
            <div className="fx-more">
              <button type="button" className="btn ghost" onClick={() => setShown(shown + PAGE)}>
                Show {Math.min(PAGE, rows.length - shown)} more
              </button>
              <span className="fx-help">
                {shown} of {rows.length} shown
              </span>
            </div>
          )}
        </>
      )}
      <p className="fx-attrib">
        Rules v{rules}
        {snapshotAt ? `, snapshot ${date(snapshotAt)}` : ""}. Profit is what the 50 most profitable wallets realized, as Coingecko ranks them. Not a finding of wrongdoing.{" "}
        <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener">
          Data provided by Coingecko
        </a>
        .
      </p>
    </section>
  );
}
