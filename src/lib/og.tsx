import { ImageResponse } from "next/og";
import { getIndex } from "@/server/data";

export const OG_SIZE = { width: 1200, height: 630 };
const ink = "#0e1a2b";
const ink2 = "#44546a";
const DOTS: [number, number, number, string][] = [
  [10, 38, 9, "#2f6fd6"], [34, 24, 9, "#0f9d94"], [34, 52, 8, "#2f6fd6"], [58, 10, 10, "#e0592a"],
  [58, 38, 8, "#2f6fd6"], [82, 0, 8, "#b38306"], [82, 24, 9, "#0f9d94"], [82, 52, 8, "#7a55d8"],
];

export function Mark({ s = 64 }: { s?: number }) {
  const k = s / 96;
  return (
    <div style={{ display: "flex", position: "relative", width: s, height: s }}>
      {DOTS.map(([x, y, r, c], i) => (
        <div key={i} style={{ position: "absolute", left: x * k, top: (y + 8) * k, width: r * 2 * k, height: r * 2 * k, borderRadius: r * k, background: c }} />
      ))}
    </div>
  );
}

/** Shared frame for the site-wide Open Graph cards: calm white card, ink text, cause-coloured dots only. */
export async function ogCard(opts: { kicker: string; title: string; sub: string; stats?: { v: string; l: string }[] }) {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#f5f8fb", padding: 40, fontFamily: "sans-serif" }}>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", background: "#ffffff", border: "2px solid #d9e1ea", borderRadius: 24, padding: "40px 56px", color: ink }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            <Mark s={56} />
            <div style={{ display: "flex", fontSize: 34, fontWeight: 800, marginLeft: 16 }}>Morgue</div>
            <div style={{ display: "flex", fontSize: 24, color: ink2, marginLeft: "auto" }}>{opts.kicker}</div>
          </div>
          <div style={{ display: "flex", fontSize: 70, fontWeight: 800, letterSpacing: -2, lineHeight: 1.05, marginTop: 40, maxWidth: 1000 }}>{opts.title}</div>
          <div style={{ display: "flex", fontSize: 30, color: ink2, marginTop: 20, maxWidth: 940 }}>{opts.sub}</div>
          {opts.stats && (
            <div style={{ display: "flex", marginTop: "auto", paddingTop: 24, borderTop: "2px solid #e7edf3" }}>
              {opts.stats.map((s) => (
                <div key={s.l} style={{ display: "flex", flexDirection: "column", flex: 1 }}>
                  <div style={{ display: "flex", fontSize: 44, fontWeight: 800 }}>{s.v}</div>
                  <div style={{ display: "flex", fontSize: 21, color: ink2, marginTop: 2 }}>{s.l}</div>
                </div>
              ))}
            </div>
          )}
          <div style={{ display: "flex", marginTop: opts.stats ? 18 : "auto", fontSize: 19, color: ink2 }}>Data provided by Coingecko. Onchain facts, not findings of wrongdoing.</div>
        </div>
      </div>
    ),
    OG_SIZE,
  );
}

export async function indexFacts() {
  const idx = await getIndex();
  const n = idx.cases.length;
  const profit = idx.cases.reduce((a, c) => a + (c.profit || 0), 0);
  const codes = new Map<string, number>();
  for (const c of idx.cases) codes.set(c.status === "undetermined" ? "U" : c.code, (codes.get(c.status === "undetermined" ? "U" : c.code) ?? 0) + 1);
  return { n, profit, codes, rules: idx.rules };
}
