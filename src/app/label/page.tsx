import type { Metadata } from "next";
import { Labeller } from "@/components/Labeller";
import { getGoldIndex } from "@/server/data";
import "../case/case.css";
import "./label.css";

export const metadata: Metadata = { title: "Labelling desk", description: "Blind labelling of the gold set.", robots: { index: false, follow: false } };

export default async function LabelPage() {
  const g = await getGoldIndex();
  return (
    <>
      <section className="wrap" style={{ padding: "40px var(--gutter) 16px" }}>
        <h1 style={{ fontSize: "var(--s4)" }}>Labelling desk</h1>
        <p className="muted" style={{ marginTop: 10, maxWidth: "62ch" }}>
          Each packet holds raw evidence for one dead token, with no verdict. Pick the underlying cause, a confidence and one sentence of reasoning. Two raters label independently; disagreements are settled together afterwards.
          {g ? ` ${g.n} packets, drawn with seed ${g.seed}.` : ""}
        </p>
      </section>
      <section className="wrap" style={{ paddingBottom: 64 }}>
        <Labeller ids={g?.packets ?? []} />
      </section>
    </>
  );
}
