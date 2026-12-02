"use client";
import "./drawers.css";
import Link from "next/link";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CAUSES, CAUSE_ORDER, MECHANISMS, ORIGINS, type VerdictCode } from "@/core/causes";
import type { IndexEntry } from "@/core/types";
import { age, date, dateTime, monthYear, short, usd } from "@/lib/format";

export type DrawerItem = IndexEntry;
type Arrange = "date" | "cause" | "origin" | "money";

const familyVar = (code: VerdictCode) => `var(--c-${code === "W1" || code === "W2" ? "W" : code})`;
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function banksFor(items: DrawerItem[], arrange: Arrange) {
  const groups = new Map<string, DrawerItem[]>();
  const push = (k: string, it: DrawerItem) => {
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(it);
  };
  if (arrange === "money") {
    groups.set("Ranked by money put in by the 50 most profitable wallets", [...items].sort((a, b) => b.moneyIn - a.moneyIn));
  } else if (arrange === "cause") {
    for (const c of CAUSE_ORDER) for (const it of items) if (it.code === c) push(CAUSES[c].short, it);
  } else if (arrange === "origin") {
    for (const o of Object.keys(ORIGINS) as (keyof typeof ORIGINS)[]) for (const it of items) if (it.origin === o) push(ORIGINS[o].name, it);
  } else {
    const sorted = [...items].sort((a, b) => b.diedAt - a.diedAt);
    for (const it of sorted) push(`Died ${monthYear(it.diedAt)}`, it);
  }
  return [...groups.entries()].map(([label, list], i) => ({ label: `Bank ${LETTERS[i % 26]}, ${label.charAt(0).toLowerCase() + label.slice(1)}`, list }));
}

function useColumns(ref: React.RefObject<HTMLDivElement | null>) {
  const [cols, setCols] = useState(6);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const t = getComputedStyle(el).gridTemplateColumns;
      setCols(Math.max(1, t.split(" ").filter(Boolean).length));
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return cols;
}

function useIsPhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const m = matchMedia("(max-width: 640px)");
    const f = () => setPhone(m.matches);
    f();
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  return phone;
}

function Handle() {
  return (
    <svg className="handle" viewBox="0 0 100 22" aria-hidden="true">
      <rect x="4" y="2" width="12" height="16" rx="2" fill="var(--steel-hi)" stroke="rgb(0 0 0 / .35)" />
      <rect x="84" y="2" width="12" height="16" rx="2" fill="var(--steel-hi)" stroke="rgb(0 0 0 / .35)" />
      <rect x="10" y="7" width="80" height="8" rx="4" fill="var(--steel-hi)" stroke="rgb(0 0 0 / .4)" />
      <rect x="14" y="8.5" width="72" height="1.6" rx=".8" fill="rgb(255 255 255 / .45)" />
    </svg>
  );
}

function Drawer({ it, open, dimmed, onOpen, btnRef }: { it: DrawerItem; open: boolean; dimmed: boolean; onOpen: () => void; btnRef: (el: HTMLButtonElement | null) => void }) {
  const cause = CAUSES[it.code];
  const label = `Case ${it.caseNo}, ${it.symbol}, died ${date(it.diedAt)}. ${it.pending ? "Held for examination." : `${it.status === "undetermined" ? "Undetermined" : `${it.status === "possible" ? "Possible" : "Probable"} cause: ${CAUSES[it.code].short}`}.`}`;
  return (
    <button ref={btnRef} type="button" className={`drawer${dimmed ? " dimmed" : ""}`} aria-expanded={open} aria-label={label} onClick={onOpen} data-case={it.caseNo}>
      <span className="cavity" />
      <span className="door">
        <span className="holder">
          <span className="card" style={{ ["--cause" as any]: familyVar(it.code) }}>
            <span className={`tab ${it.status}`} />
            <span className="code">{it.pending ? "…" : it.code}</span>
            <span className="tk">${it.symbol}</span>
            <span className="dd">Died {date(it.diedAt)}</span>
            <span className="cn">Case {it.caseNo}</span>
          </span>
        </span>
        <Handle />
      </span>
      <span className="visually-hidden">{cause.name}</span>
    </button>
  );
}

function TrayContent({ it, headingRef }: { it: DrawerItem; headingRef: React.RefObject<HTMLHeadingElement | null> }) {
  const cause = CAUSES[it.code];
  const p = it.p ?? 0;
  const verdictLine = it.pending
    ? "Held for examination: bodies are held 72 hours before a cause is recorded."
    : it.status === "undetermined"
      ? "Undetermined. The evidence does not point clearly to one cause."
      : `${it.status === "possible" ? "Possible" : "Probable"} cause: ${CAUSES[it.code].name}.`;
  return (
    <div className="tray-body">
      <div>
        <span className="toetag">
          <span className="t-k">${it.symbol}</span>
          <span className="t-l">Case</span>
          <span className="t-v">{it.caseNo}</span>
          <span className="t-l">Died</span>
          <span className="t-v">{dateTime(it.diedAt)}</span>
          <span className="t-l">Age at death</span>
          <span className="t-v">{age(it.ageAtDeathHours)}</span>
        </span>
      </div>
      <div style={{ minWidth: 0 }}>
        <h3 ref={headingRef} tabIndex={-1}>
          {it.name}
        </h3>
        <p className="muted small" style={{ margin: "4px 0 0" }}>
          {ORIGINS[it.origin].name}
        </p>
        <dl>
          <dt>Mechanism</dt>
          <dd>{MECHANISMS[it.mechanism].name}</dd>
          <dt>Finding</dt>
          <dd>{verdictLine}</dd>
          {!it.pending && it.status !== "undetermined" && (
            <>
              <dt>Probability</dt>
              <dd>
                <span className="pbar" style={{ ["--cause" as any]: familyVar(it.code) }} aria-hidden="true">
                  <span style={{ width: `${Math.round(p * 100)}%` }} />
                  <i />
                </span>
                {p.toFixed(2)} for {cause.code}; 0.60 is the line for "probable"
              </dd>
            </>
          )}
        </dl>
      </div>
      <div style={{ minWidth: 0 }}>
        <dl>
          <dt>Money in</dt>
          <dd>{usd(it.moneyIn)}</dd>
          <dt>Profit taken</dt>
          <dd>{usd(it.profit)}</dd>
          <dt>Top wallet</dt>
          <dd>{it.topWallet ? `${short(it.topWallet)} realized ${usd(it.topRealized)}` : "No wallet ended in profit"}</dd>
        </dl>
        <p className="small muted" style={{ margin: "10px 0 0" }}>
          Among the 50 most profitable wallets, per Coingecko top traders.{" "}
          <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener">
            Data provided by Coingecko
          </a>
        </p>
        <div className="actions">
          <Link className="btn small-btn" href={`/case/${it.mint}`}>
            Open case file
          </Link>
          <Link className="btn ghost small-btn" href={`/certificate/${it.mint}`}>
            View certificate
          </Link>
        </div>
      </div>
    </div>
  );
}

export function DrawerWall({ items, controls = false, defaultArrange = "origin", syncUrl = false }: { items: DrawerItem[]; controls?: boolean; defaultArrange?: Arrange; syncUrl?: boolean }) {
  const [arrange, setArrange] = useState<Arrange>(defaultArrange);
  const [filter, setFilter] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [openCase, setOpenCase] = useState<string | null>(null);
  const [closing, setClosing] = useState<string | null>(null);
  const phone = useIsPhone();
  const btns = useRef(new Map<string, HTMLButtonElement>());
  const headingRef = useRef<HTMLHeadingElement>(null);
  const banks = useMemo(() => banksFor(items, arrange), [items, arrange]);
  const byCase = useMemo(() => new Map(items.map((i) => [i.caseNo, i])), [items]);

  useEffect(() => {
    if (!syncUrl) return;
    const c = new URLSearchParams(location.search).get("case");
    if (c && byCase.has(c)) {
      setOpenCase(c);
      setTimeout(() => btns.current.get(c)?.scrollIntoView({ block: "center" }), 50);
    }
  }, [syncUrl, byCase]);

  const setUrl = useCallback(
    (c: string | null) => {
      if (!syncUrl) return;
      const u = new URL(location.href);
      if (c) u.searchParams.set("case", c);
      else u.searchParams.delete("case");
      history.replaceState(null, "", u);
    },
    [syncUrl],
  );

  const close = useCallback(() => {
    if (!openCase) return;
    const c = openCase;
    setClosing(c);
    setTimeout(() => {
      setClosing(null);
      setOpenCase((cur) => (cur === c ? null : cur));
      btns.current.get(c)?.focus({ preventScroll: true });
    }, 200);
    setUrl(null);
  }, [openCase, setUrl]);

  const toggle = (c: string) => {
    if (openCase === c) return close();
    setClosing(null);
    setOpenCase(c);
    setUrl(c);
  };

  useEffect(() => {
    if (!openCase) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    const t = setTimeout(() => headingRef.current?.focus({ preventScroll: !phone }), 270);
    return () => {
      window.removeEventListener("keydown", onKey);
      clearTimeout(t);
    };
  }, [openCase, close, phone]);

  const q = query.trim().toLowerCase();
  const matches = (it: DrawerItem) =>
    (filter.size === 0 || filter.has(it.code === "W2" ? "W1" : it.code)) && (!q || it.symbol.toLowerCase().includes(q) || it.name.toLowerCase().includes(q) || it.mint.toLowerCase().startsWith(q) || it.caseNo.includes(q));
  const shown = items.filter(matches).length;
  const openItem = openCase ? byCase.get(openCase) : null;
  const causeChips: { k: string; label: string }[] = [
    { k: "W1", label: "Liquidity withdrawn" },
    { k: "P", label: "Pre-held supply dumped" },
    { k: "D", label: "Developer selling" },
    { k: "E", label: "Early-wallet selling" },
    { k: "S", label: "Stampede" },
    { k: "F", label: "Faded" },
    { k: "U", label: "Undetermined" },
  ];

  return (
    <div>
      {controls && (
        <div className="wall-controls">
          <div>
            <span className="lbl" id="arr-l">
              Arrange by
            </span>
            <div className="seg" role="group" aria-labelledby="arr-l">
              {(
                [
                  ["date", "Date of death"],
                  ["cause", "Cause"],
                  ["origin", "Origin"],
                  ["money", "Money in"],
                ] as [Arrange, string][]
              ).map(([k, l]) => (
                <button key={k} type="button" aria-pressed={arrange === k} onClick={() => setArrange(k)}>
                  {l}
                </button>
              ))}
            </div>
          </div>
          <div style={{ flex: "1 1 260px", minWidth: 0 }}>
            <label className="lbl" htmlFor="wall-q">
              Find a ticker, name, mint or case number
            </label>
            <input id="wall-q" className="input" style={{ width: "100%" }} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. SOL2 or 26-0042" autoComplete="off" />
          </div>
          <div style={{ flexBasis: "100%" }}>
            <span className="lbl" id="cause-l">
              Show cause (others are frosted, the wall never reflows)
            </span>
            <div className="chips" role="group" aria-labelledby="cause-l">
              {causeChips.map((c) => (
                <button
                  key={c.k}
                  type="button"
                  className="chip"
                  aria-pressed={filter.has(c.k)}
                  onClick={() => {
                    const n = new Set(filter);
                    n.has(c.k) ? n.delete(c.k) : n.add(c.k);
                    setFilter(n);
                  }}
                >
                  <span className={`swatch${c.k === "U" ? " hatch" : ""}`} style={c.k === "U" ? undefined : { background: familyVar(c.k as VerdictCode) }} />
                  {c.label}
                </button>
              ))}
            </div>
          </div>
          <p className="occupancy" aria-live="polite" style={{ margin: 0 }}>
            Occupied: {items.length.toLocaleString("en-US")} drawers{filter.size || q ? `, ${shown.toLocaleString("en-US")} match` : ""}
          </p>
        </div>
      )}
      <div className="wall">
        {banks.map((b) => (
          <Bank key={b.label} label={b.label} list={b.list} openCase={openCase} closing={closing} phone={phone} matches={matches} toggle={toggle} btns={btns} headingRef={headingRef} close={close} />
        ))}
      </div>
      {phone && openItem && (
        <>
          <div className="sheet-backdrop" onClick={close} />
          <div className={`bottom-sheet${closing === openItem.caseNo ? " closing" : ""}`} role="dialog" aria-modal="true" aria-label={`Case ${openItem.caseNo}, ${openItem.symbol}`}>
            <div className="grip" aria-hidden="true" />
            <TrayContent it={openItem} headingRef={headingRef} />
            <div className="sheet-foot">
              <button type="button" className="btn ghost" onClick={close}>
                Close drawer
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function Bank({
  label,
  list,
  openCase,
  closing,
  phone,
  matches,
  toggle,
  btns,
  headingRef,
  close,
}: {
  label: string;
  list: DrawerItem[];
  openCase: string | null;
  closing: string | null;
  phone: boolean;
  matches: (it: DrawerItem) => boolean;
  toggle: (c: string) => void;
  btns: React.RefObject<Map<string, HTMLButtonElement>>;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  close: () => void;
}) {
  const gridRef = useRef<HTMLDivElement>(null);
  const cols = useColumns(gridRef);
  const openIdx = openCase ? list.findIndex((x) => x.caseNo === openCase) : -1;
  const rowEnd = openIdx >= 0 ? Math.min(list.length - 1, Math.floor(openIdx / cols) * cols + cols - 1) : -1;
  const open = openIdx >= 0 ? list[openIdx] : null;
  return (
    <section className="bank" aria-label={label}>
      <p className="nameplate">
        <span className="rivet" />
        {label}
        <span className="rivet" />
      </p>
      <div className="bank-grid" ref={gridRef}>
        {list.map((it, i) => (
          <Fragment key={it.caseNo}>
            <Drawer
              it={it}
              open={openCase === it.caseNo && closing !== it.caseNo}
              dimmed={!matches(it)}
              onOpen={() => toggle(it.caseNo)}
              btnRef={(el) => {
                if (el) btns.current.set(it.caseNo, el);
              }}
            />
            {!phone && open && i === rowEnd && (
              <div className={`tray${closing === open.caseNo ? " closing" : ""}`} role="region" aria-label={`Drawer ${open.caseNo} opened: ${open.symbol}`}>
                <TrayContent it={open} headingRef={headingRef} />
                <div style={{ padding: "0 26px 20px" }}>
                  <button type="button" className="btn ghost small-btn" onClick={close}>
                    Close drawer
                  </button>
                </div>
              </div>
            )}
          </Fragment>
        ))}
      </div>
    </section>
  );
}
