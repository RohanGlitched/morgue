import { short, solscan } from "@/lib/format";
import { pct, usd } from "@/ui/fmt";

/** Where the supply went before and at the open: bundles, outside-pool acquisitions, funders, developer check, bots. Reads data/public/v1/supply/<mint>.json; every field is optional. */
const num = (x: any): number | null => (typeof x === "number" && isFinite(x) ? x : null);
const P = (x: any) => (num(x) != null ? pct(x, 0) : "not read");
const Addr = ({ a }: { a?: string }) => (a ? <a className="mono" href={solscan("account", a)} target="_blank" rel="noopener">{short(a, 5)}<span className="sr"> on Solscan (opens in a new tab)</span></a> : <>unknown</>);
const Tx = ({ t, children }: { t?: string; children?: React.ReactNode }) => (t ? <a className="mono" href={solscan("tx", t)} target="_blank" rel="noopener">{children ?? short(t, 5)}<span className="sr"> on Solscan (opens in a new tab)</span></a> : <>{children}</>);
const KIND: Record<string, string> = { curve_buy: "bought on the launch curve", pool_buy: "bought in the pool", transfer: "received by transfer", mint: "minted to it", unknown: "not readable", unreadable: "not readable" };

/** Shown only when the on-chain read of the supply disagrees with the rule label. */
export function ChainCheckBanner({ s }: { s: any }) {
  const cc = s?.chainCheck;
  if (!cc) return null;
  const bundled = cc.bundledLaunch ? (typeof cc.bundledLaunch === "string" ? cc.bundledLaunch : cc.bundledLaunch.reason ?? cc.bundledLaunch.note ?? "Most of the supply was bought in the launch slot.") : null;
  if (cc.agreesWithLabel !== false && !bundled) return null;
  return (
    <aside className="chain-check" role="note" aria-label="On-chain check">
      {cc.agreesWithLabel === false && <><b>On-chain check: the chain disagrees with this label.</b> <span>{String(cc.reason).replace(/^./, (ch: string) => ch.toUpperCase()).replace(/\.?$/, ".")}</span> </>}
      {bundled && <><b>Bundled launch.</b> <span>{String(bundled)}</span> </>}
      <a className="u" href="#supply">See the supply path</a>
    </aside>
  );
}

export function SupplyPath({ s, symbol }: { s: any; symbol: string }) {
  if (!s) return null;
  const cov = s.coverage ?? {};
  const wins: [string, any][] = [["Launch", s.creation], ["Migration to the pool", s.graduation], ["Pool opens", s.poolOpen]];
  const readable = wins.filter(([, w]) => w?.readable);
  const top: any[] = Array.isArray(s.topWallets) ? s.topWallets : [];
  const op = s.outsidePool ?? {};
  const clusters: any[] = Array.isArray(s.funderClustersNonHub) ? s.funderClustersNonHub : Array.isArray(s.funderClusters) ? s.funderClusters : [];
  const sum = s.summary ?? {};
  const dc = s.developerCheck;
  const transfers: any[] = top.filter((w) => w.firstInbound?.kind === "transfer");
  const statusTxt = cov.status === "full" ? "All windows and wallets read" : cov.status === "partial" ? "Partly readable" : cov.status === "none" || cov.status === "unreadable" ? "Not readable" : cov.status ?? "Coverage unknown";
  return (
    <section className="case-sec" id="supply" aria-labelledby="supply-h">
      <h2 id="supply-h">Supply path</h2>
      <p className="muted case-lead">How the first tokens reached the wallets that later took the profit: at launch, in the same moments the pool opened, and from outside the pool. This describes how tokens arrived, not why, and says nothing about who owns a wallet.</p>
      <p className="supply-cov"><span className={`chip static ${cov.status === "full" ? "" : "warn"}`}>{statusTxt}</span> {cov.windowsReadable && <span className="faint small">Launch, migration and open windows read: {cov.windowsReadable}. Top wallets traced to their first tokens: {cov.walletsInboundReadable ?? "n/a"}; to their funder: {cov.walletsFunderTraced ?? "n/a"}.</span>}</p>
      {(cov.notes ?? []).map((n: string, i: number) => <p key={i} className="note">{n}</p>)}

      <div className="supply-grid">
        <div className="supply-card">
          <h3 className="case-h3">Bundles</h3>
          {readable.length ? (
            <ul className="supply-list">
              {wins.map(([label, w]) => (
                <li key={label}>
                  <span>{label}</span>
                  {w?.readable ? <b>{(w.sameSlot?.share === 0 && (w.sameSlot?.buyers ?? 0) > 0) ? "under 0.1%" : P(w.sameSlot?.share)} <small>of supply in one moment, {w.sameSlot?.buyers ?? 0} {w.sameSlot?.buyers === 1 ? "buyer" : "buyers"}</small></b> : <b className="faint">transactions could not be read</b>}
                </li>
              ))}
            </ul>
          ) : <p className="faint">The launch transactions could not be read from public RPC, so no bundle share is shown.</p>}
          <p className="faint small">A bundle is wallets that bought in the same Solana slot. Bundling is common and is not by itself wrongdoing.</p>
        </div>

        <div className="supply-card">
          <h3 className="case-h3">Bought outside the pool</h3>
          {num(op.walletsChecked) != null && op.readable !== 0 ? (
            <>
              <p><b>{op.transfers ?? transfers.length} of {op.readable ?? op.walletsChecked}</b> top-profit wallets first received tokens by transfer from another wallet{num(op.shareOfTopRealizedProfit) != null ? `, holding ${pct(op.shareOfTopRealizedProfit, 0)} of the top wallets' realized profit` : ""}.</p>
              {transfers.length > 0 ? (
                <ul className="supply-list">{transfers.slice(0, 5).map((w) => <li key={w.address}><span><Addr a={w.address} /></span><b>from <Addr a={w.firstInbound?.source} /> <small>{usd(w.realizedUsd ?? 0)} realized, <Tx t={w.firstInbound?.tx}>transaction</Tx></small></b></li>)}</ul>
              ) : <p className="faint">None. Every readable top wallet bought on the curve or in the pool.</p>}
            </>
          ) : <p className="faint">The first token movements of the top wallets could not be read.</p>}
          {op.note && <p className="faint small">{op.note}</p>}
        </div>

        <div className="supply-card">
          <h3 className="case-h3">Shared funders</h3>
          {clusters.length ? (
            <ul className="supply-list">{clusters.slice(0, 3).map((c, i) => <li key={i}><span><Addr a={c.funder} /></span><b>funded {c.size ?? c.wallets?.length} top wallets <small>that realized {usd(c.realizedUsd ?? 0)} together</small></b></li>)}</ul>
          ) : <p className="faint">{cov.walletsFunderTraced && !String(cov.walletsFunderTraced).startsWith("0/") ? "No funder paid for two or more of the top wallets." : "The funders of the top wallets could not be traced."}</p>}
          {(s.sameTransactionAcquisitions?.length ?? 0) > 0 && <p className="faint small">{s.sameTransactionAcquisitions.length} transactions bought for more than one top wallet at once.</p>}
        </div>

        <div className="supply-card">
          <h3 className="case-h3">Developer address</h3>
          {dc?.status ? (
            <p>Coingecko lists <Addr a={dc.listed} /> as developer. On chain, the {dc.basis ?? "creator"} {dc.status === "match" ? "names the same address" : dc.status === "mismatch" ? <>names <Addr a={dc.onChain} />, which is a different address</> : "could not be compared"}{dc.strength ? ` (${dc.strength} evidence)` : ""}. {dc.tx && <Tx t={dc.tx}>Creation transaction</Tx>}</p>
          ) : <p className="faint">The developer address could not be checked on chain.</p>}
          <h3 className="case-h3" style={{ marginTop: 18 }}>Repeat and bot wallets</h3>
          {s.botFlags ? <p>{s.botFlags.recurringWallets ?? 0} of the top wallets {(s.botFlags.recurringWallets ?? 0) === 1 ? "appears" : "appear"} in many other cases{num(s.botFlags.share) != null ? `, ${pct(s.botFlags.share, 0)} of their realized profit` : ""}. <span className="faint small">{s.botFlags.threshold}</span></p> : <p className="faint">Not checked.</p>}
        </div>
      </div>

      {top.length > 0 && (
        <details className="disclose" style={{ marginTop: 18 }}>
          <summary>The top {top.length} wallets and how each first got ${symbol}</summary>
          <div className="tablewrap" tabIndex={0} role="region" aria-label="Top wallets and their first tokens">
            <table className="t">
              <thead><tr><th>Wallet</th><th className="n">Realized</th><th>First tokens</th><th className="n">Share of supply</th><th>Funded by</th><th>Flag</th></tr></thead>
              <tbody>{top.map((w) => <tr key={w.address}><td><Addr a={w.address} /></td><td className="n">{usd(w.realizedUsd ?? 0)}</td><td>{KIND[w.firstInbound?.kind] ?? w.firstInbound?.kind ?? "not read"}{w.firstInbound?.secondsAfterPoolOpen != null && w.firstInbound.kind !== "transfer" && <div className="faint small">{w.firstInbound.secondsAfterPoolOpen}s after the pool opened</div>}</td><td className="n">{num(w.firstInbound?.shareOfSupply) != null ? pct(w.firstInbound.shareOfSupply, 1) : "n/a"}</td><td>{w.funder?.status === "traced" ? <Addr a={w.funder.address} /> : <span className="faint">not traced</span>}</td><td>{w.isListedDeveloper ? "listed developer" : w.bot && w.bot !== "none" ? `${w.bot} bot pattern` : <span className="faint">none</span>}</td></tr>)}</tbody>
            </table>
          </div>
        </details>
      )}
      <p className="faint small" style={{ marginTop: 12 }}>Read from {s.source ?? "public Solana RPC"}{s.generatedAt ? ` on ${new Date(s.generatedAt * 1000).toISOString().slice(0, 10)}` : ""}. Addresses link to Solscan.</p>
    </section>
  );
}
