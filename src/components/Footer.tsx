import Link from "next/link";
import { getIndex } from "@/server/data";
import { RULES_VERSION } from "@/core/causes";
import { dateTime } from "@/lib/format";
import { ScrollTop } from "./ScrollTop";

export async function Footer() {
  const idx = await getIndex();
  return (
    <footer className="footer">
      <div className="wrap">
        <div className="footer-grid">
          <div>
            <p style={{ fontWeight: 800, fontSize: "var(--s1)", marginBottom: 8 }}>Morgue</p>
            <p className="muted">
              The Solana coroner's office. We record how notable tokens died, what most probably caused it and who realized the profit. These are
              onchain facts reported by Coingecko's API, not findings of wrongdoing. Manner of death: not determined.
            </p>
            <p className="attribution">
              <a href="https://www.coingecko.com/en/api" rel="noopener" target="_blank">
                Data provided by Coingecko
              </a>
              . <a href="https://www.geckoterminal.com" rel="noopener" target="_blank">On-chain data provided by GeckoTerminal</a>. Morgue is independent and not endorsed by
              either.
            </p>
          </div>
          <div>
            <h3>The record</h3>
            <ul>
              <li><Link href="/">Report</Link></li>
              <li><Link href="/drawers">All drawers</Link></li>
              <li><Link href="/register">Burial register</Link></li>
              <li><Link href="/docs/validation">Validation</Link></li>
            </ul>
          </div>
          <div>
            <h3>For you</h3>
            <ul>
              <li><Link href="/graveyard">Your graveyard</Link></li>
              <li><Link href="/docs/api">API</Link></li>
              <li><Link href="/pricing">Pricing</Link></li>
              <li><Link href="/docs/corrections">Corrections</Link></li>
            </ul>
          </div>
          <div>
            <h3>The manual</h3>
            <ul>
              <li><Link href="/docs">Method</Link></li>
              <li><Link href="/docs/causes">Causes</Link></li>
              <li><Link href="/docs/sources">Evidence sources</Link></li>
              <li><Link href="/docs/limits">What the coroner cannot see</Link></li>
              <li><Link href="/docs/changelog">Changelog</Link></li>
            </ul>
          </div>
        </div>
        <div className="footer-base">
          <span>Rules v{RULES_VERSION}</span>
          <span>Dataset snapshot {idx.snapshotAt ? dateTime(idx.snapshotAt) : "not yet built"}</span>
          <span>{idx.cases.length.toLocaleString("en-US")} deaths on record</span>
          <span>Solana cluster for burials: {process.env.NEXT_PUBLIC_SOLANA_CLUSTER || "devnet"}</span>
          <ScrollTop />
        </div>
      </div>
    </footer>
  );
}
