import Link from "next/link";
import { Lookup } from "@/components/Lookup";
import "@/components/flows.css";

export default function CaseNotFound() {
  return (
    <div className="fx-page">
      <header className="fx-head">
        <h1>No case file for that address</h1>
        <p className="fx-lede">
          The register holds tokens that traded real money and then died. This address is not one of them: it may still be alive, it may have been too small to examine, or it may never have been in the cohort. A missing case is not a clean bill of health.
        </p>
      </header>
      <section className="fx-band">
        <h2>Try another</h2>
        <Lookup size="md" />
        <p className="fx-help" style={{ marginTop: 16 }}>
          Or <Link href="/cases">browse every case</Link>.
        </p>
      </section>
    </div>
  );
}
