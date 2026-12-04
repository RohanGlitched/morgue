"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;
import { useRouter } from "next/navigation";
import { BANDS, BAND_OF, CAUSE_LABEL, colorVar, type Band } from "./causes";
import { d, usd, usdc, ageTxt, pct } from "./fmt";
import type { VerdictCode } from "@/core/causes";
import Link from "next/link";

export interface AtlasCase { n: string; m: string; s: string; c: VerdictCode; p: number; pr: number; d: number; a: number }
export interface AtlasRow { k: Band; n: number; share: number; lo: number; hi: number; median: string }
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const NS = "http://www.w3.org/2000/svg";
function ns(tag: string, attrs: Record<string, string | number>, txt?: string) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, String(attrs[k]));
  if (txt != null) e.textContent = txt;
  return e;
}
function wrapLines(s: string, n: number) { const out: string[] = []; let cur = ""; s.split(" ").forEach((x) => { if ((cur + " " + x).trim().length > n) { out.push(cur); cur = x; } else cur = (cur + " " + x).trim(); }); if (cur) out.push(cur); return out; }

interface Dot { x: number; y: number; r: number; it: AtlasCase & { _i: number }; cy: number; el?: Element }

export function Atlas({ cases, rows, title, foot, calloutMint }: { cases: AtlasCase[]; rows: AtlasRow[]; title: string; foot: string; calloutMint?: string }) {
  const router = useRouter();
  const host = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const [table, setTable] = useState(false);
  const [active, setActive] = useState<Band | null>(null);
  const activeRef = useRef<Band | null>(null);
  const redraw = useRef<(() => void) | null>(null);
  const hl = useRef<(() => void) | null>(null);
  activeRef.current = active;
  const tableRef = useRef(false); tableRef.current = table;

  useIsoLayoutEffect(() => {
    const el = host.current!, tip = tipRef.current!;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const items = cases.map((c, i) => ({ ...c, _i: i }));
    const T0 = Math.floor(Math.min(...items.map((c) => c.d)) / 86400) * 86400 - 3 * 86400;
    const T1 = Math.ceil(Math.max(...items.map((c) => c.d)) / 86400) * 86400 + 3 * 86400;
    const PMAX = Math.max(...items.map((c) => c.pr));
    const t0d = new Date(T0 * 1000);
    const bandItems: Record<string, typeof items> = {}; BANDS.forEach((b) => (bandItems[b.k] = []));
    items.forEach((c) => bandItems[BAND_OF[c.c].k].push(c));
    // callout: biggest profit among tokens whose cause is pre-held supply, else overall
    const pool = bandItems.P.length ? bandItems.P : items;
    const star = items.find((c) => c.m === calloutMint) ?? pool.reduce((a, b) => (b.pr > a.pr ? b : a));
    const callText = `${star.s}, ${d(star.d, false)}: its 50 most profitable wallets realized ${usd(star.pr)} as it fell.`;
    const PBk: Band = bandItems.P.length ? "P" : "F";
    let callLines: string[] = [];
    let L: any = null, svg: SVGSVGElement | null = null, lastW = 0, played = false, cur: Dot | null = null;

    function swarm(list: typeof items, xs: (t: number) => number, rad: (p: number) => number) {
      const placed: Dot[] = []; const gap = 0.7;
      list.forEach((it, idx) => {
        const x0 = xs(it.d), r = rad(it.pr); let best: { x: number; y: number; cost: number } | null = null;
        const near = placed.filter((p) => Math.abs(p.x - x0) < p.r + r + gap + r * 3);
        [0, 1, -1, 2, -2, 3, -3].forEach((m) => {
          const dx = m * r * 0.85, x = x0 + dx, cand = [0];
          near.forEach((p) => { const dd = Math.abs(p.x - x), need = p.r + r + gap; if (dd < need) { const h = Math.sqrt(need * need - dd * dd); cand.push(p.y + h, p.y - h); } });
          cand.forEach((cy) => {
            for (const p of near) { const ddx = p.x - x, ddy = p.y - cy, nd = p.r + r + gap; if (ddx * ddx + ddy * ddy < nd * nd - 0.01) return; }
            const cost = Math.abs(cy) + 0.9 * Math.abs(dx) + (idx % 2 ? 0.001 : -0.001) * cy;
            if (!best || cost < best.cost) best = { x, y: cy, cost };
          });
        });
        const b = best as unknown as { x: number; y: number };
        const o = { x: b.x, y: b.y, r, it, cy: 0 } as Dot; placed.push(o); (it as any)._o = o;
      });
      return placed;
    }
    function layout(W: number, sc: number) {
      const mob = W < 720, gut = mob ? 0 : 226, x0 = gut + (mob ? 8 : 10), x1 = W - (mob ? 10 : 14);
      const xs = (t: number) => x0 + ((t - T0) / (T1 - T0)) * (x1 - x0);
      const rMin = (mob ? 1.9 : 2.3) * sc, rMax = (mob ? 5.2 : 6.6) * sc;
      const rad = (p: number) => rMin + (rMax - rMin) * Math.sqrt(Math.min(1, Math.max(0, p) / PMAX));
      const axisH = mob ? 26 : 32; let y = axisH; const bands: any[] = [], dots: Dot[] = [];
      BANDS.forEach((b) => {
        const list = bandItems[b.k].slice().sort((a, c) => a.d - c.d);
        const pl = swarm(list, xs, rad); let ext = 0; pl.forEach((o) => (ext = Math.max(ext, Math.abs(o.y) + o.r)));
        const labelH = mob ? 28 : 0, pad = mob ? 9 : 12; let extra = 0; let minH = mob ? 48 : b.k === "P" ? 78 : 62;
        if (!mob && b.k === PBk) { const first = list.length ? xs(list[0].d) : x0; const avail = first - 34 - (gut + 16); const chars = Math.max(18, Math.floor(avail / 7)); callLines = wrapLines(callText, chars); minH = Math.max(minH, 30 + (1 + callLines.length) * 18 + 16); }
        if (b.k === "P" && mob) extra = 118;
        const h = Math.max(minH, labelH + 2 * ext + 2 * pad + extra);
        const cy = b.k === "P" && mob ? y + labelH + pad + ext + 2 : b.k === "P" ? y + 34 : y + labelH + (h - labelH) / 2;
        pl.forEach((o) => { o.cy = cy + o.y; dots.push(o); });
        bands.push({ b, y, h, cy, ext }); y += h;
      });
      return { W, mob, gut, x0, x1, xs, H: y + 2, axisH, bands, dots, rad, callLines };
    }
    function highlight(k: Band | null) {
      if (!svg) return;
      el.classList.toggle("dim", !!k);
      svg.querySelectorAll(".dot").forEach((x) => x.classList.toggle("on", !k || x.getAttribute("data-k") === k));
    }
    hl.current = () => { highlight(activeRef.current); svg?.querySelectorAll(".band-label").forEach((g) => g.setAttribute("aria-pressed", String(g.getAttribute("data-k") === activeRef.current))); };
    function draw() {
      const W = Math.round(el.clientWidth); if (W < 200) return;
      let sc = 1; const tgt = W < 720 ? 540 : 470;
      for (;;) { L = layout(W, sc); if (L.H <= tgt || sc <= 0.8) break; sc = Math.round((sc - 0.05) * 100) / 100; }
      lastW = W;
      const s = ns("svg", { viewBox: `0 0 ${W} ${L.H}`, width: W, height: L.H, role: "group", "aria-label": "Chart of dead tokens by date and cause" }) as SVGSVGElement;
      for (let m = 0; m < 12; m++) {
        const yr = t0d.getUTCFullYear(); const t = Date.UTC(yr, m, 1) / 1000; if (t <= T0 + 86400 * 3 || t >= T1) continue; const x = L.xs(t);
        s.appendChild(ns("line", { x1: x, x2: x, y1: L.axisH - 6, y2: L.H, class: "grid" })); s.appendChild(ns("text", { x: x + 5, y: L.axisH - 11, class: "t-month" }, MON[m]));
      }
      { const nm = Date.UTC(t0d.getUTCFullYear(), t0d.getUTCMonth() + 1, 1) / 1000; if (L.xs(nm) - L.x0 > (L.mob ? 70 : 90)) s.appendChild(ns("text", { x: L.x0, y: L.axisH - 11, class: "t-month" }, `${MON[t0d.getUTCMonth()]} ${t0d.getUTCFullYear()}`)); }
      L.bands.forEach((B: any) => {
        s.appendChild(ns("line", { x1: 0, x2: W, y1: B.y, y2: B.y, class: "rule" }));
        const g = ns("g", { class: "band-label", tabindex: 0, role: "button", "aria-pressed": "false", "aria-label": `${B.b.name}, ${bandItems[B.b.k].length} tokens. Filter the chart`, "data-k": B.b.k });
        g.appendChild(ns("rect", { x: 0, y: B.y + 1, width: L.mob ? W : L.gut - 6, height: L.mob ? 28 : B.h - 2, fill: "transparent", class: "focus-box", rx: 6 }));
        const cnt = bandItems[B.b.k].length, hollow = B.b.k === "U";
        if (L.mob) {
          g.appendChild(ns("circle", { cx: L.x0 + 4, cy: B.y + 16, r: 4.5, fill: hollow ? "none" : colorVar(B.b.k), stroke: colorVar(B.b.k), "stroke-width": 1.6 }));
          g.appendChild(ns("text", { x: L.x0 + 16, y: B.y + 20.5, class: "t-name" }, B.b.name));
          g.appendChild(ns("text", { x: W - 10, y: B.y + 20.5, class: "t-count", "text-anchor": "end" }, `${cnt} tokens`));
        } else {
          g.appendChild(ns("circle", { cx: 7, cy: B.y + 19, r: 4.5, fill: hollow ? "none" : colorVar(B.b.k), stroke: colorVar(B.b.k), "stroke-width": 1.6 }));
          g.appendChild(ns("text", { x: 20, y: B.y + 23, class: "t-name" }, B.b.name));
          g.appendChild(ns("text", { x: L.gut - 18, y: B.y + 23, class: "t-count", "text-anchor": "end" }, String(cnt)));
          B.b.lines.forEach((ln: string, i: number) => g.appendChild(ns("text", { x: 20, y: B.y + 42 + i * 16, class: "t-plain" }, ln)));
        }
        s.appendChild(g);
      });
      s.appendChild(ns("line", { x1: 0, x2: W, y1: L.H - 1, y2: L.H - 1, class: "rule" }));
      const gd = ns("g", { class: "dots" });
      L.dots.forEach((o: Dot) => {
        const k = BAND_OF[o.it.c].k, un = k === "U";
        const c = ns("circle", { class: "dot", "data-k": k, cx: o.x, cy: o.cy, r: o.r, fill: un ? "var(--bg)" : colorVar(k), "fill-opacity": un ? 1 : 0.94, stroke: un ? "var(--c-U)" : "var(--bg)", "stroke-width": un ? 1.5 : 1.1 });
        o.el = c; gd.appendChild(c);
      });
      s.appendChild(gd);
      const ring = ns("circle", { class: "ring", r: 6, cx: -20, cy: -20, opacity: 0 }); s.appendChild(ring); L.ring = ring;
      // callout on the largest pre-held-supply case
      const no: Dot = (star as any)._o; const PB = L.bands.find((b: any) => b.b.k === (bandItems.P.length ? "P" : "F"));
      const call = ns("a", { class: "callout", opacity: 1 });
      const tl = `Open the ${star.s} case file`;
      const lines: string[] = L.mob ? wrapLines(callText, 29) : L.callLines;
      const a = document.createElementNS(NS, "a"); void a;
      call.setAttribute("tabindex", "0"); call.setAttribute("role", "link"); call.setAttribute("aria-label", tl);
      call.addEventListener("click", () => router.push(`/case/${star.m}`)); call.addEventListener("keydown", (e) => { if ((e as KeyboardEvent).key === "Enter") router.push(`/case/${star.m}`); });
      (call as SVGElement).style.cursor = "pointer";
      if (!L.mob) {
        const pxs = bandItems[PB.b.k].map((c) => ((c as any)._o as Dot).x), minPx = Math.min(...pxs), tr = Math.min(minPx - 34, no.x - 60), y0 = PB.y + 28, yc = PB.y + PB.h - 11;
        const wmax = Math.max(...lines.map((l) => l.length), 18) * 7, bw = Math.min(tr - L.gut - 6, wmax + 20);
        if (tr - L.gut > 120) {
          call.appendChild(ns("rect", { x: tr - bw + 8, y: y0 - 18, width: bw, height: (lines.length + 1) * 18 + 10, rx: 6, fill: "var(--bg)", "fill-opacity": 0.94 }));
          call.appendChild(ns("path", { d: `M${tr + 10} ${yc}H${no.x}V${no.cy + no.r + 4}`, fill: "none", stroke: "var(--ink3)", "stroke-width": 1 }));
          call.appendChild(ns("text", { x: tr, y: y0, "text-anchor": "end", class: "t-link" }, tl));
          lines.forEach((ln, i) => call.appendChild(ns("text", { x: tr, y: y0 + (i + 1) * 18, "text-anchor": "end", class: "t-callout" }, ln)));
        }
      } else {
        const ty = no.cy + no.r + 26, ax = Math.min(no.x + 8, W - 10);
        call.appendChild(ns("line", { x1: no.x, x2: no.x, y1: no.cy + no.r + 4, y2: ty - 12, stroke: "var(--ink3)", "stroke-width": 1 }));
        call.appendChild(ns("text", { x: ax, y: ty, "text-anchor": "end", class: "t-link" }, tl));
        lines.forEach((ln, i) => call.appendChild(ns("text", { x: ax, y: ty + (i + 1) * 17, "text-anchor": "end", class: "t-callout" }, ln)));
      }
      s.appendChild(call); L.callout = call;
      el.querySelector("svg")?.remove(); el.insertBefore(s, tip); svg = s;
      s.querySelectorAll(".band-label").forEach((g) => {
        const k = g.getAttribute("data-k") as Band;
        g.addEventListener("mouseenter", () => highlight(k)); g.addEventListener("mouseleave", () => highlight(activeRef.current));
        g.addEventListener("focus", () => highlight(k)); g.addEventListener("blur", () => highlight(activeRef.current));
        const tog = () => setActive(activeRef.current === k ? null : k);
        g.addEventListener("click", tog); g.addEventListener("keydown", (e) => { const ev = e as KeyboardEvent; if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); tog(); } });
      });
      hl.current?.();
      void reduce; void played; void play; call.setAttribute("opacity", "1");
    }
    function play() {
      played = true; let t0: number | null = null; const drop = 38;
      L.dots.forEach((o: Dot) => { const f = (o.x - L.x0) / (L.x1 - L.x0); (o as any)._d = f * 820 + ((o.it._i * 37) % 140); (o as any)._t = 420 + ((o.it._i * 53) % 120); o.el!.setAttribute("opacity", "0"); });
      function f(ts: number) {
        if (t0 == null) t0 = ts; const e = ts - t0; let done = true;
        L.dots.forEach((o: any) => { const p = (e - o._d) / o._t; if (p <= 0) { done = false; return; } if (p >= 1) { o.el.setAttribute("cy", o.cy); o.el.setAttribute("opacity", 1); return; } done = false; const q = 1 - Math.pow(1 - p, 4); o.el.setAttribute("cy", o.cy - (1 - q) * (drop + o.r * 2)); o.el.setAttribute("opacity", Math.min(1, p * 3)); });
        if (e > 1200 && L.callout) L.callout.setAttribute("opacity", Math.min(1, (e - 1200) / 400));
        if (!done || e < 1700) requestAnimationFrame(f); else L.callout.setAttribute("opacity", 1);
      }
      requestAnimationFrame(f);
    }
    function nearest(px: number, py: number, rad: number): Dot | null {
      let best: Dot | null = null, bd = 1e9;
      L.dots.forEach((o: Dot) => { if (activeRef.current && BAND_OF[o.it.c].k !== activeRef.current) return; const dd = Math.hypot(o.x - px, o.cy - py); if (dd < bd) { bd = dd; best = o; } });
      return bd <= rad ? best : null;
    }
    function showTip(o: Dot | null) {
      if (!o) { tip.classList.remove("show"); L?.ring?.setAttribute("opacity", "0"); cur = null; return; }
      cur = o; const c = o.it, b = BAND_OF[c.c];
      const verdict = c.c === "U" ? `Undetermined, best guess ${Math.round(c.p * 100)}%` : `${CAUSE_LABEL[c.c]}, ${Math.round(c.p * 100)}%`;
      tip.innerHTML = "";
      const mk = (cls: string, html: string) => { const e = document.createElement("div"); e.className = cls; e.innerHTML = html; tip.appendChild(e); };
      const sym = document.createElement("b"); sym.textContent = c.s; tip.appendChild(sym);
      const k = document.createElement("div"); k.className = "k"; const i = document.createElement("i"); i.style.cssText = b.k === "U" ? "background:transparent;border:1.5px solid var(--c-U)" : `background:${colorVar(b.k)}`; const sp = document.createElement("span"); sp.textContent = verdict; k.append(i, sp); tip.appendChild(k);
      mk("r", `<span>Died</span><span>${d(c.d)}</span>`); mk("r", `<span>Age at death</span><span>${ageTxt(c.a)}</span>`);
      mk("r", `<span>Profit, top 50 wallets</span><span>${usd(c.pr)}</span>`); mk("r", `<span>Case</span><span>${c.n}</span>`);
      tip.classList.add("show");
      L.ring.setAttribute("cx", String(o.x)); L.ring.setAttribute("cy", String(o.cy)); L.ring.setAttribute("r", String(o.r + 3)); L.ring.setAttribute("opacity", "1");
      const tw = tip.offsetWidth, th = tip.offsetHeight, W = el.clientWidth; let x = o.x + 14, y = o.cy - th / 2;
      if (x + tw > W) x = o.x - tw - 14; if (x < 0) x = Math.max(0, Math.min(W - tw, o.x - tw / 2)); if (y < 0) y = 4; if (y + th > L.H) y = L.H - th - 4;
      if (L.mob) { x = Math.max(0, Math.min(W - tw, o.x - tw / 2)); y = o.cy + o.r + 12; if (y + th > L.H + 6) y = o.cy - th - o.r - 12; }
      tip.style.left = x + "px"; tip.style.top = y + "px";
    }
    const pt = (e: PointerEvent) => { const r = svg!.getBoundingClientRect(), sc = L.W / r.width; return { x: (e.clientX - r.left) * sc, y: (e.clientY - r.top) * sc }; };
    const onMove = (e: PointerEvent) => { if (!svg || e.pointerType === "touch") return; const p = pt(e); showTip(nearest(p.x, p.y, 16)); };
    const onLeave = () => { if (svg) showTip(null); };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element; if (!svg || t.closest(".callout") || t.closest(".band-label")) return;
      const p = pt(e), o = nearest(p.x, p.y, e.pointerType === "touch" ? 22 : 16);
      if (o && cur === o) { router.push(`/case/${o.it.m}`); return; }
      showTip(o);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") showTip(null); };
    el.addEventListener("pointermove", onMove); el.addEventListener("pointerleave", onLeave); el.addEventListener("pointerdown", onDown); document.addEventListener("keydown", onKey);
    let rz: ReturnType<typeof setTimeout>; const onResize = () => { clearTimeout(rz); rz = setTimeout(() => { if (!tableRef.current && el.clientWidth !== lastW) { showTip(null); draw(); } }, 120); };
    const ro = new ResizeObserver(onResize); ro.observe(el);
    redraw.current = () => { if (el.clientWidth !== lastW) draw(); };
    draw();
    return () => { ro.disconnect(); el.removeEventListener("pointermove", onMove); el.removeEventListener("pointerleave", onLeave); el.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); el.querySelector("svg")?.remove(); };
  }, [cases, router]);
  useEffect(() => { hl.current?.(); }, [active]);
  useEffect(() => { if (!table) redraw.current?.(); }, [table]);

  const mx = 6.6;
  const ex = [1e4, 1e5, 1e6].map((v) => { const r = 2.3 + (mx - 2.3) * Math.sqrt(Math.min(1, v / Math.max(1, ...cases.map((c) => c.pr)))); return { v, r }; });
  return (
    <div className={"atlas-wrap" + (table ? " table" : "")}>
      <div className="atlas-head">
        <h2 id="atlas-title">{title}</h2>
        <div className="seg" role="group" aria-label="View">
          <button type="button" aria-pressed={!table} onClick={() => setTable(false)}>Chart</button>
          <button type="button" aria-pressed={table} onClick={() => setTable(true)}>Table</button>
        </div>
      </div>
      <div className="atlas" ref={host} aria-describedby="atlas-desc" style={{ display: table ? "none" : undefined }}>
        <div className="tip" ref={tipRef} role="status" />
      </div>
      <p className="sr" id="atlas-desc">A timeline of {cases.length} dead tokens grouped into seven causes of death. Hover or tap a dot for its case. The table view lists every cause with its count and share.</p>
      {table && (
        <div className="tablewrap atlas-table" tabIndex={0} role="region" aria-label="Causes of death table">
          <table className="t">
            <thead><tr><th>Cause</th><th className="n">Tokens</th><th className="n">Share, 95% interval</th><th className="n">Median age at death</th></tr></thead>
            <tbody>
              {rows.map((r) => { const b = BANDS.find((x) => x.k === r.k)!; return (
                <tr key={r.k}>
                  <td><span className={"swatch" + (r.k === "U" ? " hollow" : "")} style={{ ["--cc" as string]: colorVar(r.k) }} /><b>{b.name}</b><div className="faint" style={{ fontSize: 13.5, marginLeft: 18 }}>{b.plain}</div></td>
                  <td className="n">{r.n}</td>
                  <td className="n">{pct(r.share)}<div className="faint" style={{ fontSize: 12.5 }}>{(r.lo * 100).toFixed(1)} to {(r.hi * 100).toFixed(1)}%</div></td>
                  <td className="n">{r.median}</td>
                </tr>); })}
            </tbody>
          </table>
          <p className="note">Shares weight each token by the probability of its cause. Liquidity pulled adds its two sub-causes; its interval is their sum and indicative only. <Link className="u" href="/report">Read the full report</Link>.</p>
        </div>
      )}
      {!table && (
        <div className="atlas-foot">
          <span className="legend-size"><span>Dot area is the profit taken by the token&rsquo;s 50 most profitable wallets</span>
            {ex.map((e) => <span className="ls" key={e.v}><svg width={e.r * 2 + 2} height={e.r * 2 + 2} aria-hidden="true"><circle cx={e.r + 1} cy={e.r + 1} r={e.r} fill="var(--ink3)" fillOpacity=".55" /></svg>{usdc(e.v)}</span>)}
          </span>
          <span>{foot}</span>
        </div>
      )}
    </div>
  );
}
