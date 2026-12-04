"use client";
import "./flows.css";
import "./wallet.css";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ScanRow } from "@/app/api/scan/route";
import { causeColor } from "@/lib/cause";
import { b64ToBytes, bytesToB64, connect, signAll, solanaWallets, type Connected } from "./wallet";
import { summarize, verifyAll } from "@/core/burialDecode";
import { forgetDemoWallet, loadDemoWallet, peekDemoWallet, type DemoWallet } from "./demo-wallet";
import { date, short, solscan, usd } from "@/lib/format";

type Cluster = "mainnet-beta" | "devnet";
interface ScanResult {
  owner: string;
  cluster: Cluster;
  totalAccounts: number;
  excluded: { nft: number; wsol: number; stable: number };
  capped: boolean;
  cap: number;
  coingecko: string;
  rows: ScanRow[];
  topProfiteer: { address: string; usd: number; tokens: number } | null;
  burialsEnabled: boolean;
  error?: string;
}
interface Built {
  transactions: string[];
  /** HMAC receipts for the relay, one per transaction (absent when the server has no relay secret). */
  receipts?: (string | null)[];
  /** Filled in by the browser from the transactions themselves, never from server text. */
  checked?: { summary: string; lines: string[] };
  skipped?: { account: string; label: string; reason: string }[];
  steps: { account: string; label: string; words: string[]; lamports: number }[][];
  lamportsReturned: number;
  feeLamportsEstimate: number;
  simulation: { ok: boolean; err: string | null }[];
  error?: string;
}
type Phase =
  | { k: "idle" }
  | { k: "building" }
  | { k: "confirm"; built: Built }
  | { k: "signing"; built: Built; done: number; sigs: string[] }
  | { k: "done"; sigs: string[]; lamports: number; n: number; cluster: Cluster }
  | { k: "error"; msg: string; sigs: string[] };

const VALUE_GUARD = 5;
export const MAINNET_NOTE = "Burials run on Solana devnet with practice tokens. Your mainnet wallet is only read, never signed";
const sol = (l: number) => (l / 1e9).toFixed(6);
const isAddress = (s: string) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s.trim());

export function WalletCheck({ initial, defaultCluster, demoExample }: { initial: string | null; defaultCluster: Cluster; demoExample?: string | null }) {
  const setUrl = (u: string) => window.history.replaceState(null, "", u);
  const [addr, setAddr] = useState(initial ?? "");
  const [cluster, setCluster] = useState<Cluster>(defaultCluster);
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [override, setOverride] = useState<Set<string>>(new Set());
  const [conn, setConn] = useState<Connected | null>(null);
  const [demo, setDemo] = useState<DemoWallet | null>(null);
  const [demoOn, setDemoOn] = useState<boolean | null>(null);
  const [demoState, setDemoState] = useState<"idle" | "funding" | "error">("idle");
  const [wallets, setWallets] = useState<ReturnType<typeof solanaWallets>>([]);
  const [phase, setPhase] = useState<Phase>({ k: "idle" });
  const [understood, setUnderstood] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    fetch("/api/demo")
      .then((r) => r.json())
      .then((j) => setDemoOn(!!j.available))
      .catch(() => setDemoOn(false));
  }, []);
  useEffect(() => {
    const t = setTimeout(() => setWallets(solanaWallets()), 300);
    return () => clearTimeout(t);
  }, []);

  async function run(a: string, c: Cluster) {
    setLoading(true);
    setErr(null);
    setScan(null);
    setSel(new Set());
    setPhase((p) => (p.k === "done" ? p : { k: "idle" }));
    try {
      const r = await fetch(`/api/scan?address=${encodeURIComponent(a)}&cluster=${c}`);
      const j = (await r.json()) as ScanResult;
      if (!r.ok) throw new Error(j.error || "The scan failed.");
      setScan(j);
    } catch (e: any) {
      setErr(e.message || "The scan failed. Try again.");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    if (initial && isAddress(initial)) {
      peekDemoWallet().then((w) => {
        if (w && w.address === initial) setDemo(w);
      });
      run(initial, defaultCluster);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);

  const signerAddress = demo?.address ?? conn?.account.address ?? null;
  const rows = scan?.rows ?? [];
  const groups = useMemo(
    () => [
      { id: "dead", title: "In the register", hint: "Each has a case file with its cause of death.", list: rows.filter((r) => r.status === "dead") },
      { id: "prov", collapse: true, title: "Dead, but not in our cohort", hint: "Under $1,000 of liquidity and no real trading this week, per Coingecko. We have no cause for these.", list: rows.filter((r) => r.status === "provisional") },
      { id: "test", title: "Devnet test tokens", hint: "Devnet tokens have no market. They are here to try the burial end to end.", list: rows.filter((r) => r.status === "test") },
      { id: "unk", collapse: true, title: "Unknown to Coingecko", hint: "No market data found. Close only if you know what it is.", list: rows.filter((r) => r.status === "unknown") },
      { id: "alive", collapse: true, title: "Still trading", hint: "Not eligible: these still have a market.", list: rows.filter((r) => r.status === "alive") },
    ],
    [rows],
  );
  const burialsOn = !!scan?.burialsEnabled;
  const tooValuable = (r: ScanRow) => (r.valueUsd ?? 0) >= VALUE_GUARD && !override.has(r.account);
  const lockReason = (r: ScanRow): string | null => {
    if (r.status === "alive") return "Still trading, so it is not eligible for burial.";
    if (r.ineligible) return r.ineligible + ".";
    if (!burialsOn) return null;
    if (tooValuable(r)) return `Worth ${usd(r.valueUsd)} now. Sell it instead, or allow burial.`;
    return null;
  };
  const selectable = (r: ScanRow) => burialsOn && r.status !== "alive" && !r.ineligible && !tooValuable(r);
  const buriableRows = rows.filter((r) => r.status !== "alive" && !r.ineligible);
  const rentAll = buriableRows.reduce((a, r) => a + r.lamports, 0);
  const chosen = rows.filter((r) => sel.has(r.account));
  const chosenLamports = chosen.reduce((a, r) => a + r.lamports, 0);
  const canSign = burialsOn && !!scan && !!signerAddress && signerAddress === scan.owner;
  const toggle = (r: ScanRow) => {
    const n = new Set(sel);
    n.has(r.account) ? n.delete(r.account) : n.add(r.account);
    setSel(n);
  };

  async function startDemo() {
    setDemoState("funding");
    setErr(null);
    try {
      const w = await loadDemoWallet();
      const r = await fetch("/api/demo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ owner: w.address }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "The demo wallet could not be set up.");
      setDemo(w);
      setConn(null);
      setCluster("devnet");
      setAddr(w.address);
      setDemoState("idle");
      await run(w.address, "devnet");
      setUrl(`/wallet/${w.address}?cluster=devnet`);
    } catch (e: any) {
      setDemoState("error");
      setErr(e.message || "The demo wallet could not be set up.");
    }
  }

  async function startBurial() {
    if (!scan) return;
    setPhase({ k: "building" });
    try {
      const r = await fetch("/api/bury", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ owner: scan.owner, cluster: scan.cluster, accounts: [...sel], allowValuable: [...override], labels: Object.fromEntries(chosen.map((c) => [c.mint, c.symbol ?? short(c.mint)])) }),
      });
      const j = (await r.json()) as Built;
      if (!r.ok) throw new Error(j.error || "Could not prepare the burial.");
      if (!j.simulation.every((s) => s.ok)) throw new Error("The network's test run rejected this burial: " + (j.simulation.find((s) => !s.ok)?.err ?? "unknown error") + ". Nothing was signed.");
      // Decode what the server returned. Refuse to go on unless it is only burns, closes and rent back to this wallet.
      const skippedSet = new Set((j.skipped ?? []).map((k) => k.account));
      const v = verifyAll(j.transactions.map(b64ToBytes), scan.owner, [...sel].filter((a) => !skippedSet.has(a)));
      if (!v.ok) throw new Error("Morgue stopped before your wallet was asked to sign: the prepared transaction is not a plain burial. " + v.problems.slice(0, 2).join(" ") + " Nothing was signed.");
      j.checked = { summary: v.decoded.map((d) => summarize(d)).join("; "), lines: v.decoded.flatMap((d) => d.lines) };
      setUnderstood(false);
      setPhase({ k: "confirm", built: j });
      setTimeout(() => dialogRef.current?.showModal(), 0);
    } catch (e: any) {
      setPhase({ k: "error", msg: e.message, sigs: [] });
    }
  }

  async function signAndSend(built: Built) {
    if (!scan) return;
    dialogRef.current?.close();
    const sigs: string[] = [];
    setPhase({ k: "signing", built, done: 0, sigs });
    try {
      const txs = built.transactions.map(b64ToBytes);
      const again = verifyAll(txs, scan.owner);
      if (!again.ok) throw new Error("The prepared transaction is not a plain burial, so it was not sent to your wallet. " + again.problems[0]);
      const signed = demo ? await demo.signAll(txs) : conn ? await signAll(conn, txs, scan.cluster === "devnet" ? "solana:devnet" : "solana:mainnet") : null;
      if (!signed) throw new Error("No wallet is connected.");
      for (const [i, s] of signed.entries()) {
        const r = await fetch("/api/bury", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ signed: bytesToB64(s), receipt: built.receipts?.[i] ?? null }) });
        const j = await r.json();
        if (j.signature) sigs.push(j.signature);
        if (!j.ok) throw new Error(`Transaction ${i + 1} of ${signed.length} failed: ${j.err || j.error}. The ones before it went through; scan again before retrying.`);
        setPhase({ k: "signing", built, done: i + 1, sigs: [...sigs] });
      }
      setPhase({ k: "done", sigs, lamports: built.lamportsReturned, n: built.steps.flat().length, cluster: scan.cluster });
      setSel(new Set());
      await run(scan.owner, scan.cluster);
    } catch (e: any) {
      const m = String(e?.message || e);
      setPhase({ k: "error", msg: /reject|denied|cancel/i.test(m) ? "You declined the signature in your wallet. Nothing was closed." : m, sigs });
    }
  }

  const cause = (r: ScanRow) => (r.causeShort ? r.causeShort : r.status === "test" ? "Not in our cohort (devnet test token)" : r.status === "alive" ? "Still trading" : r.status === "unknown" ? "Not in our cohort, unknown to Coingecko" : "Not in our cohort");

  return (
    <div className="wc">
      <div className="wc-card">
        <form
          className="wc-form"
          onSubmit={(e) => {
            e.preventDefault();
            const a = addr.trim();
            if (!isAddress(a)) {
              setErr("That is not a Solana address. Paste a wallet address of 32 to 44 letters and numbers.");
              return;
            }
            setDemo(null);
            setErr(null);
            setUrl(`/wallet/${a}${cluster === "devnet" ? "?cluster=devnet" : ""}`);
            run(a, cluster);
          }}
          noValidate
        >
          <label className="fx-label" htmlFor="wc-addr">
            Wallet address
          </label>
          <div className="fx-field">
            <input id="wc-addr" value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="Paste a Solana wallet address" spellCheck={false} autoComplete="off" aria-invalid={!!err} aria-describedby={err ? "wc-err" : "wc-help"} />
            <button className="btn" type="submit" disabled={loading}>
              {loading ? "Scanning…" : "Scan wallet"}
            </button>
          </div>
          {err ? (
            <p id="wc-err" role="alert" className="fx-err">
              {err}
            </p>
          ) : (
            <p id="wc-help" className="fx-help">
              Reading is free and read only. Nothing is signed until you press the close button and approve it in your wallet.
            </p>
          )}
        </form>

        <div className="wc-opts">
          <div>
            <span className="fx-label" id="wc-net">
              Network
            </span>
            <div className="seg" role="group" aria-labelledby="wc-net">
              <button type="button" aria-pressed={cluster === "mainnet-beta"} onClick={() => setCluster("mainnet-beta")}>
                Mainnet
              </button>
              <button type="button" aria-pressed={cluster === "devnet"} onClick={() => setCluster("devnet")}>
                Devnet
              </button>
            </div>
            <p className="fx-help">{cluster === "mainnet-beta" ? `${MAINNET_NOTE}.` : "Full burial with test tokens."}</p>
          </div>
          <div>
            <span className="fx-label">Sign with</span>
            {signerAddress ? (
              <p className="wc-signer">
                <span className="mono">{short(signerAddress, 5)}</span> {demo ? "(devnet demo wallet)" : `(${conn?.wallet.name})`}{" "}
                <button
                  type="button"
                  className="fx-link"
                  onClick={() => {
                    setConn(null);
                    setDemo(null);
                    forgetDemoWallet();
                  }}
                >
                  Disconnect
                </button>
              </p>
            ) : (
              <div className="wc-btns">
                {wallets.map((w) => (
                  <button
                    key={w.name}
                    type="button"
                    className="chip"
                    onClick={async () => {
                      try {
                        const c = await connect(w);
                        if (c) {
                          setConn(c);
                          setDemo(null);
                          setAddr(c.account.address);
                          setUrl(`/wallet/${c.account.address}${cluster === "devnet" ? "?cluster=devnet" : ""}`);
                          run(c.account.address, cluster);
                        }
                      } catch {
                        setErr("The wallet did not connect. Unlock it and try again.");
                      }
                    }}
                  >
                    Connect {w.name}
                  </button>
                ))}
                {wallets.length === 0 && <p className="fx-help">No Solana wallet found in this browser. Open it from Phantom, Solflare or Backpack, or use the demo.</p>}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="wc-demo">
        <div>
          <h2>No wallet? Try the devnet demo</h2>
          <p className="muted">
            We make a throwaway wallet in your browser, give it a little devnet SOL and three test tokens, then you close them for real on devnet and get the rent back. Devnet money has no value; nothing here touches mainnet.
          </p>
        </div>
        <button type="button" className="btn alt" onClick={startDemo} disabled={demoState === "funding" || demoOn === false}>
          {demoState === "funding" ? "Setting up the demo wallet…" : "Use the devnet demo wallet"}
        </button>
        {demoOn === false && (
          <p className="fx-help" style={{ flexBasis: "100%" }} role="status">
            The demo is switched off on this site right now. You can still switch to devnet above and scan a devnet wallet of your own.
          </p>
        )}
      </div>

      {loading && <ScanProgress />}

      {phase.k === "done" && (
        <section className="wc-result ok" aria-live="polite" aria-labelledby="wc-done">
          <h2 id="wc-done">
            Closed {phase.n} {phase.n === 1 ? "account" : "accounts"}. {sol(phase.lamports)} SOL returned.
          </h2>
          <p className="muted">{phase.cluster === "devnet" ? "This ran on devnet, so the SOL is test money." : ""} Each transaction is on the public chain:</p>
          <ul className="wc-sigs">
            {phase.sigs.map((s) => (
              <li key={s}>
                <a className="mono" href={solscan("tx", s, phase.cluster)} target="_blank" rel="noopener">
                  {s.slice(0, 14)}…{s.slice(-6)}
                  <span className="sr"> on Solscan (opens in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
          <p className="fx-help">The list below was read again from the chain after the burial.</p>
        </section>
      )}
      {phase.k === "error" && (
        <section className="wc-result bad" role="alert">
          <h2>Nothing was lost, but the burial did not finish</h2>
          <p>{phase.msg}</p>
          {phase.sigs.length > 0 && (
            <ul className="wc-sigs">
              {phase.sigs.map((s) => (
                <li key={s}>
                  <a className="mono" href={solscan("tx", s, scan?.cluster)} target="_blank" rel="noopener">
                    {s.slice(0, 14)}…
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {phase.k === "signing" && (
        <p className="wc-result" role="status">
          Sending transaction {phase.done + 1} of {phase.built.transactions.length}. Keep this tab open.
        </p>
      )}

      {scan && (
        <>
          <section className="wc-tally" aria-live="polite" aria-labelledby="wc-sum">
            <h2 id="wc-sum">
              {buriableRows.length} {buriableRows.length === 1 ? "account" : "accounts"} can be closed
            </h2>
            <div className="wc-stats">
              <div>
                <b>{sol(rentAll)} SOL</b>
                <span>rent you would get back if you closed every eligible account</span>
              </div>
              <div>
                <b>{sol(chosenLamports)} SOL</b>
                <span>for the {sel.size} you have selected</span>
              </div>
              <div>
                <b>{scan.totalAccounts}</b>
                <span>
                  token accounts read from {scan.cluster === "devnet" ? "devnet" : "mainnet"}; set aside {scan.excluded.nft} NFTs, {scan.excluded.wsol} wrapped SOL, {scan.excluded.stable} stablecoins
                </span>
              </div>
            </div>
            {!burialsOn && (
              <p className="wc-lock" role="note">
                {MAINNET_NOTE}. To try the whole flow, switch to devnet or use the demo wallet.
              </p>
            )}
            {scan.topProfiteer && (
              <p className="note">
                The wallet that realized the most from tokens in this list:{" "}
                <a className="mono" href={solscan("account", scan.topProfiteer.address)} target="_blank" rel="noopener">
                  {short(scan.topProfiteer.address, 5)}
                </a>{" "}
                ({usd(scan.topProfiteer.usd)} across {scan.topProfiteer.tokens} of these tokens). An onchain fact, not a finding of wrongdoing.
              </p>
            )}
            <p className="note">
              Rent is read from each account, never assumed. {scan.capped ? `Showing the first ${scan.cap}. ` : ""}
              {scan.coingecko !== "ok" ? "Coingecko was unavailable for some tokens. " : ""}
              <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener">
                Data provided by Coingecko
              </a>
              .
            </p>
          </section>

          {rows.length === 0 && (
            <div className="fx-empty">
              <h2>{phase.k === "done" ? "Everything is closed" : "Nothing to close here"}</h2>
              <p>
                {phase.k === "done"
                  ? "The chain shows no token accounts left in this wallet. Use the demo wallet button again for a fresh set of test tokens."
                  : `This wallet holds no fungible token accounts on ${scan.cluster === "devnet" ? "devnet" : "mainnet"}, so there is no rent to recover. Check another address, or try the demo wallet above.`}
              </p>
            </div>
          )}

          {groups
            .filter((g) => g.list.length)
            .map((g) => (
              <GroupSection key={g.id} g={g} sol={sol} render={(r) => {
                    const reason = lockReason(r);
                    const disabled = !selectable(r);
                    return (
                      <li key={r.account} className="wc-row" style={{ ["--cause" as any]: r.code ? causeColor(r.code) : "var(--c-U)" }}>
                        <label className="wc-check">
                          <input type="checkbox" checked={sel.has(r.account)} disabled={disabled} onChange={() => toggle(r)} aria-describedby={reason ? `why-${r.account}` : undefined} />
                          <span className="sr">Select {r.symbol ?? r.mint} to close</span>
                        </label>
                        <span className="wc-tok">
                          <span className="fx-tk">{r.symbol ? `$${r.symbol}` : short(r.mint, 5)}</span>
                          <span className="wc-cause">{cause(r)}</span>
                        </span>
                        <span className="wc-cell" data-l="Died">
                          {r.diedAt ? date(r.diedAt) : "—"}
                        </span>
                        <span className="wc-cell" data-l="Balance">
                          {r.amount.toLocaleString("en-US", { maximumFractionDigits: 2 })}
                        </span>
                        <span className="wc-cell" data-l="Worth now">
                          {r.valueUsd == null ? <span className="faint">price unavailable</span> : (r.valueSource as string) === "no-market" ? <span className="faint">no market price</span> : usd(r.valueUsd)}
                        </span>
                        <span className="wc-cell wc-rent" data-l="Rent back">
                          {sol(r.lamports)} SOL
                        </span>
                        <span className="wc-cell wc-link">
                          {r.caseNo ? (
                            <Link href={`/case/${r.mint}`}>Case {r.caseNo}</Link>
                          ) : (
                            <a href={solscan("token", r.mint, scan.cluster)} target="_blank" rel="noopener">
                              Solscan<span className="sr"> (opens in a new tab)</span>
                            </a>
                          )}
                        </span>
                        {reason && (
                          <span className="wc-why" id={`why-${r.account}`}>
                            {reason}
                            {tooValuable(r) && r.status !== "alive" && !r.ineligible && burialsOn && (
                              <>
                                {" "}
                                <button type="button" className="fx-link" onClick={() => setOverride(new Set([...override, r.account]))}>
                                  Allow burial
                                </button>
                              </>
                            )}
                          </span>
                        )}
                      </li>
                    );
              }} />
            ))}
        </>
      )}

      {sel.size > 0 && scan && (
        <div className="wc-bar" role="region" aria-label="Close selected accounts">
          <span>
            <b>{sel.size}</b> selected, <b>{sol(chosenLamports)} SOL</b> back to you
          </span>
          {!canSign && <span className="small muted">{!signerAddress ? "Connect the wallet that owns these accounts, or use the demo wallet." : "The connected wallet does not own these accounts."}</span>}
          <button type="button" className="btn" disabled={!canSign || phase.k === "building" || phase.k === "signing"} onClick={startBurial}>
            {phase.k === "building" ? "Preparing…" : "Close them"}
          </button>
        </div>
      )}

      <dialog ref={dialogRef} className="wc-dialog" onClose={() => phase.k === "confirm" && setPhase({ k: "idle" })} aria-labelledby="bd-h">
        {phase.k === "confirm" && (
          <div>
            <h2 id="bd-h">
              Close {phase.built.steps.flat().length} {phase.built.steps.flat().length === 1 ? "account" : "accounts"}
            </h2>
            <p>
              This burns{" "}
              {phase.built.steps
                .flat()
                .slice(0, 3)
                .map((s) => s.label)
                .join(", ")}
              {phase.built.steps.flat().length > 3 ? ` and ${phase.built.steps.flat().length - 3} more` : ""}, then closes the accounts. <b>Burning cannot be undone.</b> {sol(phase.built.lamportsReturned)} SOL goes back to your wallet.
            </p>
            <p className="small muted">
              {phase.built.transactions.length} {phase.built.transactions.length === 1 ? "transaction" : "transactions"}, network fee about {(phase.built.feeLamportsEstimate / 1e9).toFixed(6)} SOL, Morgue fee none. Each was test-run on {scan?.cluster === "devnet" ? "devnet" : "mainnet"} before you saw this.
            </p>
            {!!phase.built.skipped?.length && (
              <p className="small">
                <b>Left out:</b> {phase.built.skipped.map((k) => `${k.label} (${k.reason.replace(/^Skipped: /, "")})`).join("; ")}.
              </p>
            )}
            {phase.built.checked && (
              <p className="small">
                <b>Checked in your browser, from the transaction itself:</b> {phase.built.checked.summary}. Anything else and this screen would not have opened.
              </p>
            )}
            <details>
              <summary>Every instruction, decoded from the transaction</summary>
              <ol className="small">
                {(phase.built.checked?.lines ?? phase.built.steps.flat().flatMap((s) => s.words)).map((w, i) => <li key={i}>{w}</li>)}
              </ol>
              <p className="small muted">The memo lists Morgue&rsquo;s register address as a read-only key, so the burial appears in the register.</p>
            </details>
            <label className="wc-understand">
              <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
              <span>I understand burning cannot be undone</span>
            </label>
            <div className="wc-btns" style={{ marginTop: 16 }}>
              <button type="button" className="btn" disabled={!understood} onClick={() => signAndSend(phase.built)}>
                Sign and close
              </button>
              <button type="button" className="btn alt" onClick={() => dialogRef.current?.close()}>
                Keep them
              </button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}

const PAGE_SIZE = 50;
function ScanProgress() {
  const [t, setT] = useState(0);
  useEffect(() => {
    const i = setInterval(() => setT((x) => x + 1), 1000);
    return () => clearInterval(i);
  }, []);
  const pctDone = Math.round(92 * (1 - Math.exp(-t / 14)));
  return (
    <div className="wc-prog" role="status" aria-live="polite">
      <div className="wc-prog-top"><b>Scanning the wallet</b><span>{t}s</span></div>
      <div className="wc-prog-bar" aria-hidden="true"><i style={{ width: `${pctDone}%` }} /></div>
      <ol className="wc-prog-steps">
        <li>Read every token account from Solana</li>
        <li>Match each token against the register</li>
        <li>Ask Coingecko about the tokens we do not know</li>
      </ol>
      <p className="fx-help">Large wallets take up to half a minute. Nothing is signed during a scan.</p>
    </div>
  );
}

function GroupSection({ g, render, sol }: { g: { id: string; title: string; hint: string; collapse?: boolean; list: ScanRow[] }; render: (r: ScanRow) => React.ReactNode; sol: (l: number) => string }) {
  const [open, setOpen] = useState(!g.collapse);
  const [page, setPage] = useState(0);
  const pages = Math.ceil(g.list.length / PAGE_SIZE);
  const slice = g.list.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const rent = g.list.reduce((a, r) => a + r.lamports, 0);
  const regionId = `gl-${g.id}`;
  return (
    <section className="wc-group" aria-labelledby={`g-${g.id}`}>
      <div className="wc-ghead">
        <h2 id={`g-${g.id}`}>
          {g.title} <span className="faint">({g.list.length})</span>
        </h2>
        <p className="muted small">{g.hint}</p>
      </div>
      {g.collapse && (
        <button type="button" className="wc-sum" aria-expanded={open} aria-controls={regionId} onClick={() => setOpen(!open)}>
          <span><b>{g.list.length}</b> {g.list.length === 1 ? "account" : "accounts"} in this group</span>
          <span>{sol(rent)} SOL of rent</span>
          <span className="wc-sum-go">{open ? "Hide the list" : "Show the list"}</span>
        </button>
      )}
      {open && (
        <div id={regionId}>
          <div className="wc-head" aria-hidden="true">
            <span /><span>Token and cause</span><span>Died</span><span>Balance</span><span>Worth now</span><span>Rent back</span><span>Details</span>
          </div>
          <ul className="wc-list">{slice.map(render)}</ul>
          {pages > 1 && (
            <nav className="wc-pager" aria-label={`${g.title}, pages`}>
              <button type="button" className="btn ghost small-btn" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
              <span role="status">{page * PAGE_SIZE + 1} to {Math.min(g.list.length, (page + 1) * PAGE_SIZE)} of {g.list.length}</span>
              <button type="button" className="btn ghost small-btn" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Next</button>
            </nav>
          )}
        </div>
      )}
    </section>
  );
}
