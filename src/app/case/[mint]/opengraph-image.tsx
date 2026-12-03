import { ImageResponse } from "next/og";
import { CAUSES, MECHANISMS } from "@/core/causes";
import { withhold } from "@/core/display";
import { getCase } from "@/server/data";
import { dateTime, usd } from "@/lib/format";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Morgue case record";
export const revalidate = 3600;

const COLORS: Record<string, string> = { F: "#2f6fd6", S: "#0f9d94", W1: "#e0592a", W2: "#e0592a", E: "#7a55d8", P: "#b38306", D: "#c0408a", U: "#6b7a8e" };

export default async function Og({ params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  const c = await getCase(mint);
  const v = c?.verdict;
  const determined = !!c && !c.pending && v!.status !== "undetermined" && !!v!.top;
  const p = determined ? v!.posterior[v!.top!] ?? 0 : 0;
  const cause = !c ? "Case not found" : c.pending ? "Held for examination" : determined ? CAUSES[v!.top!].short : "Undetermined";
  const col = COLORS[determined ? v!.top! : "U"];
  const ink = "#0e1a2b";
  const ink2 = "#44546a";
  const row = (k: string, val: string) => (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, paddingRight: 24 }}>
      <div style={{ display: "flex", fontSize: 22, color: ink2 }}>{k}</div>
      <div style={{ display: "flex", fontSize: 30, fontWeight: 700, color: ink, marginTop: 4 }}>{val}</div>
    </div>
  );
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#f5f8fb", padding: 40, fontFamily: "sans-serif" }}>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", background: "#ffffff", border: "2px solid #d9e1ea", borderTop: `10px solid ${col}`, borderRadius: 24, padding: "40px 52px", color: ink }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 24, color: ink2 }}>
            <div style={{ display: "flex", fontWeight: 700, color: ink }}>Morgue</div>
            <div style={{ display: "flex" }}>{c ? `Case ${c.caseNo}` : ""}</div>
          </div>
          <div style={{ display: "flex", fontSize: 96, fontWeight: 800, marginTop: 20, letterSpacing: -3 }}>{c ? `$${withhold(c.symbol)}`.slice(0, 14) : "Unknown token"}</div>
          <div style={{ display: "flex", alignItems: "center", marginTop: 8 }}>
            <div style={{ width: 22, height: 22, borderRadius: 11, background: determined ? col : "transparent", border: `3px solid ${col}`, marginRight: 14 }} />
            <div style={{ display: "flex", fontSize: 40, fontWeight: 700 }}>{cause}</div>
            {determined && <div style={{ display: "flex", fontSize: 40, color: ink2, marginLeft: 16 }}>{Math.round(p * 100)}%</div>}
          </div>
          {c && (
            <div style={{ display: "flex", marginTop: 40, paddingTop: 26, borderTop: "2px solid #e7edf3" }}>
              {row("Died", dateTime(c.diedAt))}
              {row("Fall", MECHANISMS[c.mechanism].name)}
              {row("Profit taken", usd(c.money.profit))}
            </div>
          )}
          <div style={{ display: "flex", marginTop: "auto", fontSize: 20, color: ink2 }}>Data provided by Coingecko. Onchain facts, not findings of wrongdoing.</div>
        </div>
      </div>
    ),
    size,
  );
}
