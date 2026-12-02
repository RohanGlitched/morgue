import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { CAUSES, CONDITIONS, MECHANISMS, ORIGINS, RULES_VERSION } from "@/core/causes";
import { verdictLine } from "@/components/CaseBits";
import { PrintButton } from "@/components/PrintButton";
import { getCase, getIndex } from "@/server/data";
import { age, dateTime, duration, short } from "@/lib/format";
import "../cert.css";

export const revalidate = 3600;
export const dynamicParams = true;

export async function generateStaticParams() {
  const idx = await getIndex();
  return idx.cases.slice(0, 200).map((c) => ({ mint: c.mint }));
}

export async function generateMetadata({ params }: { params: Promise<{ mint: string }> }): Promise<Metadata> {
  const { mint } = await params;
  const c = await getCase(mint);
  if (!c) return { title: "Certificate not found" };
  return {
    title: `Death certificate: $${c.symbol}`,
    description: `Died ${dateTime(c.diedAt)}. ${verdictLine(c)} Morgue rules v${RULES_VERSION}.`,
  };
}

function guilloche() {
  // a banknote-style lattice: two pairs of phase-shifted sine waves, horizontal and vertical
  const wave = (phase: number, vertical: boolean) => {
    const pts: string[] = [];
    for (let i = 0; i <= 28; i += 1) {
      const a = 14 + 6 * Math.sin((i / 28) * Math.PI * 2 + phase);
      pts.push(vertical ? `${a.toFixed(2)},${i}` : `${i},${a.toFixed(2)}`);
    }
    return `<polyline points='${pts.join(" ")}' fill='none' stroke='%2364907A' stroke-width='0.7' stroke-opacity='0.55'/>`;
  };
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 28 28'>${wave(0, false)}${wave(Math.PI, false)}${wave(0, true)}${wave(Math.PI, true)}</svg>`;
  return `url("data:image/svg+xml,${svg.replace(/</g, "%3C").replace(/>/g, "%3E").replace(/"/g, "'")}")`;
}

export default async function CertificatePage({ params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  const c = await getCase(mint);
  if (!c) notFound();
  const site = process.env.MORGUE_SITE_URL || "http://localhost:3102";
  const qr = await QRCode.toString(`${site}/case/${c.mint}`, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#1E2B38", light: "#FFFFFF" } });
  const v = c.verdict;
  const p = v.top ? v.posterior[v.top] ?? 0 : 0;
  const onsetMin = c.peakAt ? (c.diedAt - c.peakAt) / 60 : null;
  return (
    <div className="wrap cert-page">
      <nav aria-label="Breadcrumb" className="small" style={{ marginBottom: 16 }}>
        <Link href="/drawers">Drawers</Link> <span aria-hidden="true">/</span> <Link href={`/case/${c.mint}`}>Case {c.caseNo}</Link> <span aria-hidden="true">/</span> Certificate
      </nav>
      <div className="cert-actions">
        <PrintButton />
        <Link className="btn ghost small-btn" href={`/case/${c.mint}`}>
          Open case file
        </Link>
      </div>
      <div className="guilloche" style={{ ["--guilloche" as any]: guilloche() }}>
        <article className="cert" aria-labelledby="cert-h">
          <header className="cert-head">
            <p className="issuer">Morgue, the Solana coroner's office. Register of token deaths</p>
            <h1 id="cert-h">Certificate of Death</h1>
            <p className="regno">Case {c.caseNo}</p>
          </header>
          {!c.pending && (
            <div className={`stamp${v.status === "undetermined" ? " undetermined" : ""}`} aria-hidden="true">
              <span className="s1">{v.status === "probable" ? "PROBABLE" : v.status === "possible" ? "POSSIBLE" : "UNDETERMINED"}</span>
              <span className="s2">{v.status === "undetermined" ? "cause not assigned" : `cause ${p.toFixed(2)}`}</span>
            </div>
          )}
          <div className="boxes">
            <div className="box w4">
              <span className="bl">
                <b>1</b>Name of token
              </span>
              <span className="bv">
                {c.name} (${c.symbol})
              </span>
            </div>
            <div className="box">
              <span className="bl">
                <b>6</b>Age at death
              </span>
              <span className="bv">{age(c.ageAtDeathHours)}</span>
            </div>
            <div className="box w6">
              <span className="bl">
                <b>2</b>Mint address
              </span>
              <span className="bv">{c.mint}</span>
            </div>
            <div className="box w3">
              <span className="bl">
                <b>3</b>Date of birth (pool created)
              </span>
              <span className="bv">{dateTime(c.bornAt)}</span>
            </div>
            <div className="box w3">
              <span className="bl">
                <b>4</b>Date and time of death
              </span>
              <span className="bv">{dateTime(c.diedAt)}</span>
            </div>
            <div className="box w3">
              <span className="bl">
                <b>5</b>Place of death
              </span>
              <span className="bv">
                {c.dex === "pumpswap" ? "PumpSwap" : "Meteora DAMM v2"} pool {short(c.pool, 5)}
              </span>
            </div>
            <div className="box w3">
              <span className="bl">
                <b>7</b>Informant
              </span>
              <span className="bv">Coingecko API, retrieved {dateTime(c.retrievedAt)}</span>
            </div>
            <div className="box w6">
              <span className="bl">
                <b>32</b>Part I. Chain of events leading to death. Approximate interval, onset to death
              </span>
              <div className="part-row">
                <span className="pl">(a)</span>
                <span className="bv">Immediate cause: {MECHANISMS[c.mechanism].name.toLowerCase()}</span>
                <span className="bv">{onsetMin != null && onsetMin >= 0 ? duration(onsetMin) : "—"}</span>
              </div>
              <div className="part-row">
                <span className="pl">(b)</span>
                <span className="bv">Due to: {c.pending ? "held for examination" : v.status === "undetermined" ? "undetermined" : v.status === "possible" ? v.possible.map((k) => CAUSES[k].short.toLowerCase()).join(", or ") : CAUSES[v.code].name.toLowerCase()}</span>
                <span className="bv">{v.status === "undetermined" ? "—" : `probability ${p.toFixed(2)}`}</span>
              </div>
            </div>
            <div className="box w6">
              <span className="bl">
                <b>32</b>Part II. Other significant conditions contributing to death
              </span>
              <span className="bv">{c.conditions.length ? c.conditions.map((x) => `${x} ${CONDITIONS[x].toLowerCase()}`).join("; ") : "None recorded"}</span>
            </div>
            <div className="box w4">
              <span className="bl">
                <b>37</b>Manner of death
              </span>
              <span className="bv">Not determined. Morgue reports mechanisms, not intent.</span>
            </div>
            <div className="box">
              <span className="bl">
                <b>38</b>Origin
              </span>
              <span className="bv">{ORIGINS[c.origin].name}</span>
            </div>
            <div className="box w3">
              <span className="bl">
                <b>45</b>Certifier
              </span>
              <span className="bv">Morgue rules v{RULES_VERSION}</span>
            </div>
            <div className="box w3">
              <span className="bl">
                <b>46</b>Money in, 50 most profitable wallets
              </span>
              <span className="bv">${c.money.in.toLocaleString("en-US")}</span>
            </div>
          </div>
          <div className="cert-foot">
            <div>
              <p className="small" style={{ margin: 0, fontWeight: 600 }}>
                Registrar's hash
              </p>
              <p className="hashline">sha256:{c.hash}</p>
              <p className="small muted" style={{ margin: 0 }}>
                Onchain facts from{" "}
                <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener">
                  Coingecko's API
                </a>{" "}
                (
                <a href="https://www.geckoterminal.com" target="_blank" rel="noopener">
                  on-chain data provided by GeckoTerminal
                </a>
                ), not findings of wrongdoing.
              </p>
            </div>
            <div className="qr" aria-label="QR code linking to the case file" role="img" dangerouslySetInnerHTML={{ __html: qr }} />
          </div>
        </article>
      </div>
    </div>
  );
}
