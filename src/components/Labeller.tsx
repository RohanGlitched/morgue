"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { PriceChart } from "@/components/PriceChart";
import { dateTime, price, short, usd } from "@/lib/format";

const CODES = [
  { code: "W1", name: "Liquidity pulled by the developer or first provider" },
  { code: "W2", name: "Liquidity pulled by another wallet" },
  { code: "P", name: "Sold by wallets with no recorded buys" },
  { code: "D", name: "Developer address took a large share" },
  { code: "E", name: "Early buyers took most of the profit" },
  { code: "S", name: "Stampede: many sellers, no one dominant" },
  { code: "F", name: "Faded: no shock, trading thinned out" },
  { code: "U", name: "Undetermined" },
] as const;

interface Label {
  code: string;
  confidence: "low" | "medium" | "high";
  reason: string;
  at: number;
}

const KEY = (rater: string) => `morgue-labels-${rater}`;

function load(rater: string): Record<string, Label> {
  try {
    return JSON.parse(localStorage.getItem(KEY(rater)) || "{}");
  } catch {
    return {};
  }
}
function save(rater: string, v: Record<string, Label>) {
  try {
    localStorage.setItem(KEY(rater), JSON.stringify(v));
  } catch {
    /* storage blocked: labels stay in memory; export before leaving */
  }
}

function csv(rater: string, labels: Record<string, Label>, ids: string[]) {
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const rows = ["id,rater,code,confidence,reason,labelled_at"];
  for (const id of ids) {
    const l = labels[id];
    if (l) rows.push([id, rater, l.code, l.confidence, esc(l.reason), new Date(l.at).toISOString()].join(","));
  }
  return rows.join("\n");
}

export function Labeller({ ids }: { ids: string[] }) {
  const [rater, setRater] = useState("a");
  const [labels, setLabels] = useState<Record<string, Label>>({});
  const [i, setI] = useState(0);
  const [packet, setPacket] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [draft, setDraft] = useState<Partial<Label>>({});

  useEffect(() => setLabels(load(rater)), [rater]);
  const id = ids[i];

  useEffect(() => {
    if (!id) return;
    setPacket(null);
    setErr(null);
    fetch(`/api/gold/${id}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(setPacket)
      .catch(() => setErr(`Packet ${id} did not load. Check that worker/gold.ts has run, then reload.`));
  }, [id]);

  useEffect(() => setDraft(labels[id] ?? { confidence: "medium", reason: "" }), [id, labels]);

  const done = useMemo(() => ids.filter((x) => labels[x]).length, [ids, labels]);

  const commit = useCallback(() => {
    if (!draft.code || !draft.reason?.trim()) return;
    const next = { ...labels, [id]: { code: draft.code, confidence: (draft.confidence ?? "medium") as Label["confidence"], reason: draft.reason.trim(), at: Date.now() } };
    setLabels(next);
    save(rater, next);
    const nextOpen = ids.findIndex((x, k) => k > i && !next[x]);
    if (nextOpen >= 0) setI(nextOpen);
  }, [draft, labels, id, rater, ids, i]);

  const download = () => {
    const blob = new Blob([csv(rater, labels, ids)], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `labels-${rater}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  if (!ids.length)
    return (
      <p className="sheet">
        No evidence packets yet. Run <code>npm run worker:gold</code> after the cohort is classified, then reload this page.
      </p>
    );

  const removes = (packet?.liquidityEvents?.events ?? []).filter((e: any) => e.kind === "remove");
  const marks = removes.slice(0, 20).map((e: any) => ({ t: e.t, label: "removal", kind: "remove" as const }));
  const sells = packet?.windowSells?.trades ?? [];

  return (
    <div className="lab">
      <div className="lab-bar sheet">
        <div>
          <label className="lbl" htmlFor="rater">
            Rater
          </label>
          <select id="rater" className="input" value={rater} onChange={(e) => setRater(e.target.value)}>
            <option value="a">Rater A</option>
            <option value="b">Rater B</option>
          </select>
        </div>
        <p className="lab-progress">
          <b>{done}</b> of {ids.length} labelled
          <span className="lab-meter" aria-hidden="true">
            <span style={{ width: `${(done / ids.length) * 100}%` }} />
          </span>
        </p>
        <button className="btn ghost small-btn" onClick={download} disabled={!done}>
          Download labels-{rater}.csv
        </button>
      </div>

      <nav className="lab-ids" aria-label="Packets">
        {ids.map((x, k) => (
          <button key={x} className={`lab-id${k === i ? " on" : ""}${labels[x] ? " done" : ""}`} onClick={() => setI(k)} aria-current={k === i ? "true" : undefined} aria-label={`${x}${labels[x] ? ", labelled" : ""}`}>
            {x.slice(1)}
          </button>
        ))}
      </nav>

      <div className="cols lab-main">
        <section className="c-8 lab-evidence" aria-live="polite">
          {err && <p className="sheet">{err}</p>}
          {!err && !packet && <p className="sheet muted">Loading packet {id}…</p>}
          {packet && (
            <>
              <div className="sheet">
                <h2 style={{ fontSize: "var(--s2)" }}>
                  Packet {packet.id}: {packet.token.symbol}
                </h2>
                <p className="small" style={{ margin: "6px 0 0" }}>
                  {packet.token.name}. Pool on {packet.pool.dex === "pumpswap" ? "PumpSwap" : "Meteora DAMM v2"} created {dateTime(packet.pool.createdAt)}.{" "}
                  {packet.launchpad ? "Graduated from a launchpad." : "No launchpad record."} Reserve now {usd(packet.reserveNowUsd)}.
                </p>
                <p className="small" style={{ margin: "6px 0 0" }}>
                  <a href={packet.token.solscan} target="_blank" rel="noopener">
                    Token on Solscan
                  </a>{" "}
                  ·{" "}
                  <a href={packet.pool.solscan} target="_blank" rel="noopener">
                    Pool on Solscan
                  </a>
                  {packet.developerAddress && (
                    <>
                      {" "}
                      · Developer address <span className="typed">{short(packet.developerAddress, 5)}</span>
                      {packet.developerHoldingPctNow != null ? `, holds ${Number(packet.developerHoldingPctNow).toFixed(1)}% now` : ""}
                    </>
                  )}
                </p>
              </div>
              <div className="sheet">
                <PriceChart series={packet.dayCloses} marks={marks} title="Daily closes" />
                {packet.minuteCloses?.length > 1 && <PriceChart series={packet.minuteCloses} marks={marks} title="One-minute closes around the peak" height={180} />}
              </div>
              <div className="sheet">
                <h3>Top traders by realized profit</h3>
                <div className="scroll-x">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Address</th>
                        <th className="r">Realized</th>
                        <th className="r">Bought</th>
                        <th className="r">Sold</th>
                        <th className="r">Buys / sells</th>
                        <th className="r">Avg buy</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(packet.topTraders ?? []).slice(0, 15).map((t: any) => (
                        <tr key={t.address}>
                          <td className="typed">
                            {short(t.address)}
                            {t.address === packet.developerAddress ? " (developer)" : ""}
                          </td>
                          <td className="r">{usd(t.realizedUsd)}</td>
                          <td className="r">{usd(t.boughtUsd)}</td>
                          <td className="r">{usd(t.soldUsd)}</td>
                          <td className="r">
                            {t.buys} / {t.sells}
                          </td>
                          <td className="r">{t.avgBuy == null ? "none recorded" : price(t.avgBuy)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <div className="sheet">
                <h3>Liquidity</h3>
                {!packet.liquidityEvents?.tracked ? (
                  <p className="small muted">Liquidity events are not tracked for this pool type.</p>
                ) : removes.length === 0 ? (
                  <p className="small">No removals recorded. Pool quote balance now: {packet.poolQuoteBalanceNow ?? "unknown"}.</p>
                ) : (
                  <ul className="small">
                    {removes.slice(0, 10).map((e: any) => (
                      <li key={e.tx}>
                        {dateTime(e.t)}: {usd(e.usd)} removed by <span className="typed">{short(e.from)}</span>
                        {e.from === packet.developerAddress ? " (developer)" : ""}
                      </li>
                    ))}
                  </ul>
                )}
                <h3 style={{ marginTop: 16 }}>Collapse-window sells</h3>
                {sells.length ? (
                  <p className="small">
                    {sells.length} sells between {dateTime(packet.windowSells.from)} and {dateTime(packet.windowSells.to)}, {usd(sells.reduce((a: number, s: any) => a + s.usd, 0))} in all, from{" "}
                    {new Set(sells.map((s: any) => s.from)).size} wallets. Largest: {usd(Math.max(...sells.map((s: any) => s.usd)))}.
                  </p>
                ) : (
                  <p className="small muted">No trade-level sells were fetched for this case.</p>
                )}
              </div>
            </>
          )}
        </section>

        <aside className="c-4">
          <form
            className="sheet lab-form"
            onSubmit={(e) => {
              e.preventDefault();
              commit();
            }}
          >
            <fieldset>
              <legend className="lbl">Underlying cause</legend>
              {CODES.map((c) => (
                <label key={c.code} className={`lab-opt${draft.code === c.code ? " on" : ""}`}>
                  <input type="radio" name="code" value={c.code} checked={draft.code === c.code} onChange={() => setDraft({ ...draft, code: c.code })} />
                  <b>{c.code}</b> <span>{c.name}</span>
                </label>
              ))}
            </fieldset>
            <fieldset>
              <legend className="lbl">Confidence</legend>
              <div className="lab-conf">
                {(["low", "medium", "high"] as const).map((v) => (
                  <label key={v} className={`lab-opt${draft.confidence === v ? " on" : ""}`}>
                    <input type="radio" name="conf" value={v} checked={draft.confidence === v} onChange={() => setDraft({ ...draft, confidence: v })} />
                    {v}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="lbl" htmlFor="reason">
              One sentence: what in the data points to this
            </label>
            <textarea id="reason" className="input lab-reason" rows={3} value={draft.reason ?? ""} onChange={(e) => setDraft({ ...draft, reason: e.target.value })} />
            <button className="btn" type="submit" disabled={!draft.code || !draft.reason?.trim()}>
              {labels[id] ? "Update label" : "Save label and go to next"}
            </button>
            <p className="small muted" style={{ margin: 0 }}>
              Labels are kept in this browser only. Download the CSV when you finish a session. See <a href="/docs/validation">the codebook</a>.
            </p>
          </form>
        </aside>
      </div>
    </div>
  );
}
