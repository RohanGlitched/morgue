import Link from "next/link";
import { Logo } from "./Logo";
import { ScrollTop } from "./ScrollTop";

export function Footer({ snapshot }: { snapshot?: string }) {
  return (
    <footer className="footer">
      <div className="wrap">
        <div className="f-grid">
          <div>
            <Link className="brand" href="/"><Logo />Morgue</Link>
            <p className="about">A public record of how notable Solana tokens died, built on Coingecko's onchain data. Free to read and free to use. No fee on wallet clean-ups.</p>
          </div>
          <div><h3>Product</h3><ul><li><Link href="/report">Report</Link></li><li><Link href="/cases">Case files</Link></li><li><Link href="/graveyard">Wallet check</Link></li><li><Link href="/register">Burial register</Link></li></ul></div>
          <div><h3>Developers</h3><ul><li><Link href="/docs">API reference</Link></li><li><Link href="/docs/api">Response specimen</Link></li><li><Link href="/pricing">Limits and pricing</Link></li></ul></div>
          <div><h3>Method</h3><ul><li><Link href="/method">How a cause is decided</Link></li><li><Link href="/method#causes">The seven causes</Link></li><li><Link href="/validation">Validation</Link></li><li><Link href="/method#limits">Limits</Link></li></ul></div>
          <div><h3>Data</h3><ul><li><a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener">Coingecko API</a></li><li><a href="https://www.geckoterminal.com" target="_blank" rel="noopener">GeckoTerminal</a></li><li><Link href="/report#cite">Cite Morgue</Link></li><li><Link href="/method#cohort">Cohort definition</Link></li></ul></div>
        </div>
        <div className="f-bottom">
          <p>
            <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener">Data provided by Coingecko</a>; on-chain data provided by GeckoTerminal. Morgue is independent and not endorsed by either.
            {snapshot ? ` ${snapshot}` : ""} Cause labels describe what the data shows. They are not accusations against any person or wallet. Not financial advice.
          </p>
          <ScrollTop />
        </div>
      </div>
    </footer>
  );
}
