import { ImageResponse } from "next/og";
import { CAUSES, MECHANISMS } from "@/core/causes";
import { getCase } from "@/server/data";
import { dateTime } from "@/lib/format";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Morgue death certificate";

export default async function Og({ params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  const c = await getCase(mint);
  const v = c?.verdict;
  const p = v?.top ? v.posterior[v.top] ?? 0 : 0;
  const cause = !c ? "" : c.pending ? "Held for examination" : v!.status === "undetermined" ? "Undetermined" : CAUSES[v!.code].short;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#E2E8E4", padding: 28 }}>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", background: "#F7F9F6", border: "3px solid #1E2B38", padding: "40px 52px", position: "relative", color: "#1E2B38" }}>
          <div style={{ display: "flex", fontSize: 24, color: "#4A5866" }}>Morgue, the Solana coroner's office</div>
          <div style={{ display: "flex", fontSize: 58, fontWeight: 800, marginTop: 6 }}>Certificate of Death</div>
          <div style={{ display: "flex", fontSize: 24, color: "#4A5866", marginTop: 4 }}>{c ? `Case ${c.caseNo}` : "Case not found"}</div>
          <div style={{ display: "flex", marginTop: 36, borderTop: "2px solid #1E2B38", borderLeft: "2px solid #1E2B38" }}>
            <div style={{ display: "flex", flexDirection: "column", width: 520, borderRight: "2px solid #1E2B38", borderBottom: "2px solid #1E2B38", padding: "10px 16px" }}>
              <div style={{ fontSize: 18, color: "#4A5866" }}>1 Name of token</div>
              <div style={{ fontSize: 44, fontFamily: "monospace", fontWeight: 700 }}>{c ? `$${c.symbol}`.slice(0, 18) : "—"}</div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", flex: 1, borderRight: "2px solid #1E2B38", borderBottom: "2px solid #1E2B38", padding: "10px 16px" }}>
              <div style={{ fontSize: 18, color: "#4A5866" }}>4 Date and time of death</div>
              <div style={{ fontSize: 30, fontFamily: "monospace" }}>{c ? dateTime(c.diedAt) : "—"}</div>
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", borderLeft: "2px solid #1E2B38", borderRight: "2px solid #1E2B38", borderBottom: "2px solid #1E2B38", padding: "10px 16px" }}>
            <div style={{ fontSize: 18, color: "#4A5866" }}>32 Part I (a) immediate cause, (b) due to</div>
            <div style={{ fontSize: 30, fontFamily: "monospace" }}>{c ? `(a) ${MECHANISMS[c.mechanism].name}` : ""}</div>
            <div style={{ fontSize: 30, fontFamily: "monospace" }}>{c ? `(b) ${cause}` : ""}</div>
          </div>
          <div style={{ display: "flex", marginTop: "auto", fontSize: 20, color: "#4A5866" }}>Data provided by Coingecko. Manner of death: not determined.</div>
          {c && !c.pending && (
            <div
              style={{
                position: "absolute",
                right: 60,
                top: 70,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                border: "5px solid #5B3F8F",
                color: "#5B3F8F",
                padding: "10px 24px",
                borderRadius: 6,
                transform: "rotate(-4deg)",
              }}
            >
              <div style={{ fontSize: 46, fontWeight: 800, letterSpacing: 3 }}>{v!.status === "probable" ? "PROBABLE" : v!.status === "possible" ? "POSSIBLE" : "UNDETERMINED"}</div>
              <div style={{ fontSize: 24, fontWeight: 700 }}>{v!.status === "undetermined" ? "cause not assigned" : `cause ${p.toFixed(2)}`}</div>
            </div>
          )}
        </div>
      </div>
    ),
    size,
  );
}
