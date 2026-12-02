"use client";
import "./graveyard.css";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ScanRow } from "@/app/api/scan/route";
import { causeVarOf } from "./CaseBits";
import { b64ToBytes, bytesToB64, connect, signAll, solanaWallets, type Connected } from "./wallet";
import { date, short, solscan, usd } from "@/lib/format";
import { isAddress } from "./WalletForm";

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
  steps: { account: string; label: string; words: string[]; lamports: number }[][];
  lamportsReturned: number;
  feeLamportsEstimate: number;
  simulation: { ok: boolean; err: string | null }[];
  error?: string;
}
type Phase = { k: "idle" } | { k: "building" } | { k: "confirm"; built: Built } | { k: "signing"; built: Built; done: number; sigs: string[] } | { k: "done"; sigs: string[]; lamports: number; n: number } | { k: "error"; msg: string; sigs: string[] };

const VALUE_GUARD = 5;
const sol = (l: number) => (l / 1e9).toFixed(5);

export function Graveyard({ initial, defaultCluster }: { initial: string | null; defaultCluster: Cluster }) {
  const router = useRouter();
  const [addr, setAddr] = useState(initial ?? "");
  const [cluster, setCluster] = useState<Cluster>(defaultCluster);
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [override, setOverride] = useState<Set<string>>(new Set());
  const [conn, setConn] = useState<Connected | null>(null);
  const [wallets, setWallets] = useState<ReturnType<typeof solanaWallets>>([]);
  const [phase, setPhase] = useState<Phase>({ k: "idle" });
  const [understood, setUnderstood] = useState(false);
  const [confirmAll, setConfirmAll] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setWallets(solanaWallets()), 300);
    return () => clearTimeout(t);
  }, []);

  async function run(a: string, c: Cluster) {
    setLoading(true);
    setErr(null);
    setScan(null);
    setSel(new Set());
    setPhase({ k: "idle" });
    try {
      const r = await fetch(`/api/scan?address=${encodeURIComponent(a)}&cluster=${c}`);
      const j = (await r.json()) as ScanResult;
      if (!r.ok) throw new Error(j.error || "Scan failed.");
      setScan(j);
    } catch (e: any) {
      setErr(e.message || "Scan failed. Try again.");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    if (initial && isAddress(initial)) run(initial, defaultCluster);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);

  const rows = scan?.rows ?? [];
  const dead = rows.filter((r) => r.status === "dead");
  const prov = rows.filter((r) => r.status === "provisional");
  const test = rows.filter((r) => r.status === "test");
  const alive = rows.filter((r) => r.status === "alive");
  const unknown = rows.filter((r) => r.status === "unknown");
  const buriable = (r: ScanRow) => r.status !== "alive" && !r.ineligible;
  const tooValuable = (r: ScanRow) => (r.valueUsd ?? 0) >= VALUE_GUARD && !override.has(r.account);
  const selectable = (r: ScanRow) => buriable(r) && !tooValuable(r);
  const rentLocked = [...dead, ...prov, ...test, ...unknown].reduce((a, r) => a + r.lamports, 0);
  const putIn = dead.reduce((a, r) => a + (r.putIn ?? 0), 0);
  const tookOut = dead.reduce((a, r) => a + (r.tookOut ?? 0), 0);
  const causeCount = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of dead) if (r.causeShort) m.set(r.causeShort, (m.get(r.causeShort) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [dead]);
  const chosen = rows.filter((r) => sel.has(r.account));
  const chosenLamports = chosen.reduce((a, r) => a + r.lamports, 0);
  const canSign = !!conn && !!scan && conn.account.address === scan.owner && scan.burialsEnabled;

  const toggle = (r: ScanRow) => {
    const n = new Set(sel);
    n.has(r.account) ? n.delete(r.account) : n.add(r.account);
    setSel(n);
  };

  async function startBurial() {
    if (!scan) return;
    setPhase({ k: "building" });
    try {
      const r = await fetch("/api/bury", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ owner: scan.owner, cluster: scan.cluster, accounts: [...sel], labels: Object.fromEntries(chosen.map((c) => [c.mint, c.symbol ?? short(c.mint)])) }) });
      const j = (await r.json()) as Built;
      if (!r.ok) throw new Error(j.error || "Could not prepare the burial.");
      if (!j.simulation.every((s) => s.ok)) throw new Error("The network's simulation rejected this burial: " + (j.simulation.find((s) => !s.ok)?.err ?? "unknown error") + ". Nothing was signed.");
      setUnderstood(false);
      setPhase({ k: "confirm", built: j });
      setTimeout(() => dialogRef.current?.showModal(), 0);
    } catch (e: any) {
      setPhase({ k: "error", msg: e.message, sigs: [] });
    }
  }

  async function signAndSend(built: Built) {
    if (!conn || !scan) return;
    dialogRef.current?.close();
    const sigs: string[] = [];
    setPhase({ k: "signing", built, done: 0, sigs });
    try {
      const chain = scan.cluster === "devnet" ? "solana:devnet" : "solana:mainnet";
      const signed = await signAll(conn, built.transactions.map(b64ToBytes), chain);
      for (const [i, s] of signed.entries()) {
        const r = await fetch("/api/bury", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ signed: bytesToB64(s) }) });
        const j = await r.json();
        if (j.signature) sigs.push(j.signature);
        if (!j.ok) throw new Error(`Transaction ${i + 1} of ${signed.length} failed: ${j.err || j.error}. The ones before it went through; scan again before retrying.`);
        setPhase({ k: "signing", built, done: i + 1, sigs: [...sigs] });
      }
      const n = built.steps.flat().length;
      setPhase({ k: "done", sigs, lamports: built.lamportsReturned, n });
      setSel(new Set());
    } catch (e: any) {
      const m = String(e?.message || e);
      setPhase({ k: "error", msg: /reject|denied|cancel/i.test(m) ? "You declined the signature in your wallet. Nothing was buried." : m, sigs });
    }
  }

  const groups: { title: string; hint: string; list: ScanRow[] }[] = [
    { title: "In the register", hint: "Examined by Morgue: each has a case file and a certificate.", list: dead },
    { title: "Dead, not yet examined", hint: "Under $1,000 of liquidity and no real trading this week, per Coingecko. Provisional: tick to bury.", list: prov },
    { title: "Devnet test tokens", hint: "Tokens on devnet have no market. Use them to try the burial end to end.", list: test },
    { title: "Unknown to Coingecko", hint: "No market data found. Bury only if you know what it is.", list: unknown },
    { title: "Still trading", hint: "Not eligible for burial.", list: alive },
  ];

  return (
    <div className="gy">
      <form
        className="gy-form sheet"
        onSubmit={(e) => {
          e.preventDefault();
          const a = addr.trim();
          if (!isAddress(a)) {
            setErr("That is not a Solana address. Paste a wallet address of 32 to 44 letters and numbers.");
            return;
          }
          router.replace(`/graveyard/${a}${cluster === "devnet" ? "?cluster=devnet" : ""}`);
          run(a, cluster);
        }}
      >
        <div style={{ minWidth: 0 }}>
          <label className="lbl" htmlFor="gy-addr">
            Wallet address
          </label>
          <div className="field">
            <input id="gy-addr" value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="Paste a Solana wallet address" spellCheck={false} autoComplete="off" />
            <button className="btn" type="submit" disabled={loading}>
              {loading ? "Opening…" : "Open graveyard"}
            </button>
          </div>
        </div>
        <div className="gy-opts">
          <div>
            <span className="lbl" id="cl-l">
              Network
            </span>
            <div className="seg" role="group" aria-labelledby="cl-l">
              <button type="button" aria-pressed={cluster === "mainnet-beta"} onClick={() => setCluster("mainnet-beta")}>
                Mainnet, read only
              </button>
              <button type="button" aria-pressed={cluster === "devnet"} onClick={() => setCluster("devnet")}>
                Devnet, test burials
              </button>
            </div>
          </div>
          <div>
            <span className="lbl">Wallet for signing</span>
            {conn ? (
              <p className="typed" style={{ margin: "10px 0 0" }}>
                {conn.wallet.name}: {short(conn.account.address)}{" "}
                <button type="button" className="linkish" onClick={() => setConn(null)}>
                  Disconnect
                </button>
              </p>
            ) : wallets.length ? (
              <div className="chips">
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
                          setAddr(c.account.address);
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
              </div>
            ) : (
              <p className="small muted" style={{ margin: "10px 0 0" }}>
                No Solana wallet found in this browser. You can still open any graveyard; burying needs Phantom, Solflare or Backpack.
              </p>
            )}
          </div>
        </div>
        {err && (
          <p role="alert" className="gy-err">
            {err}
          </p>
        )}
        {!scan && !loading && !err && (
          <p className="small muted" style={{ margin: 0 }}>
            Try a public wallet with 1,440 token accounts:{" "}
            <button type="button" className="linkish typed" onClick={() => setAddr("8MLfT7t7dF9hmqPStcPA2TmvzeedVqFdq34xaVMx4aRb")}>
              8MLf…4aRb
            </button>
          </p>
        )}
      </form>

      {loading && (
        <div aria-busy="true" aria-live="polite" className="gy-list">
          <p className="muted">Reading token accounts from Solana, then checking each mint against the register and Coingecko…</p>
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="gy-row skeleton" />
          ))}
        </div>
      )}

      {scan && (
        <>
          <section className="gy-tally sheet" aria-live="polite">
            <h2>
              Your graveyard: {dead.length + prov.length + test.length} {dead.length + prov.length + test.length === 1 ? "token" : "tokens"}
            </h2>
            {scan.cluster === "mainnet-beta" && dead.length > 0 && (
              <p>
                You put in {usd(putIn)} and took out {usd(tookOut)} on the {dead.length} in the register{putIn === 0 ? " (Coingecko has no trades for this wallet on them)" : ""}.{" "}
                {causeCount[0] ? `Leading cause: ${causeCount[0][0].toLowerCase()} (${causeCount[0][1]}).` : ""}
              </p>
            )}
            <p>
              <b>{sol(rentLocked)} SOL</b> of rent is locked in these accounts. Burying returns it to you; Morgue takes no fee.
            </p>
            {scan.topProfiteer && (
              <p className="small">
                The wallet that realized the most from tokens in your graveyard:{" "}
                <a className="typed" href={solscan("account", scan.topProfiteer.address)} target="_blank" rel="noopener">
                  {short(scan.topProfiteer.address)}
                </a>{" "}
                ({usd(scan.topProfiteer.usd)} across {scan.topProfiteer.tokens} of your tokens). An onchain fact, not a finding of wrongdoing.
              </p>
            )}
            <p className="small muted">
              {scan.totalAccounts} token accounts read from {scan.cluster === "devnet" ? "devnet" : "mainnet"}; set aside {scan.excluded.nft} NFTs, {scan.excluded.wsol} wrapped SOL and {scan.excluded.stable} stablecoins.
              {scan.capped ? ` Showing the first ${scan.cap}.` : ""} {scan.coingecko !== "ok" ? "Coingecko data was unavailable for some mints." : ""}{" "}
              <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener">
                Data provided by Coingecko
              </a>
              .
            </p>
            {!scan.burialsEnabled && (
              <p className="gy-note">
                Burials are switched on for devnet only while we finish review. Switch the network to devnet to try the full burial with test tokens; mainnet graveyards are read only for now.
              </p>
            )}
          </section>

          {rows.length === 0 && (
            <p className="sheet">
              No dead tokens here. This wallet holds no fungible token accounts on {scan.cluster === "devnet" ? "devnet" : "mainnet"}. Check another address.
            </p>
          )}

          {groups
            .filter((g) => g.list.length)
            .map((g) => (
              <section key={g.title} className="gy-group" aria-labelledby={`g-${g.title}`}>
                <div className="gy-group-head">
                  <h3 id={`g-${g.title}`}>
                    {g.title} <span className="muted">({g.list.length})</span>
                  </h3>
                  <p className="small muted">{g.hint}</p>
                  {g.title !== "Still trading" && scan.burialsEnabled && (
                    <button
                      type="button"
                      className="btn ghost small-btn"
                      onClick={() => {
                        if (!confirmAll) return setConfirmAll(true);
                        const n = new Set(sel);
                        for (const r of g.list) if (selectable(r)) n.add(r.account);
                        setSel(n);
                        setConfirmAll(false);
                      }}
                    >
                      {confirmAll ? "Tap again to select them all" : "Select all in this group"}
                    </button>
                  )}
                </div>
                <ul className="gy-list">
                  {g.list.map((r) => {
                    const reason = r.status === "alive" ? "Still trading: not eligible for burial" : r.ineligible ? r.ineligible : !scan.burialsEnabled ? "Burials run on devnet for now" : tooValuable(r) ? `Worth ${usd(r.valueUsd)} now: sell it instead, or tick to bury anyway` : null;
                    const disabled = r.status === "alive" || !!r.ineligible || !scan.burialsEnabled || tooValuable(r);
                    return (
                      <li key={r.account} className="gy-row" style={{ ["--cause" as any]: r.code ? causeVarOf(r.code) : "var(--steel)" }}>
                        <label className="gy-check">
                          <input type="checkbox" checked={sel.has(r.account)} disabled={disabled} onChange={() => toggle(r)} aria-describedby={reason ? `why-${r.account}` : undefined} />
                          <span className="visually-hidden">Select {r.symbol ?? r.mint} for burial</span>
                        </label>
                        <span className="gy-tag">
                          <span className="gy-tk typed">{r.symbol ? `$${r.symbol}` : short(r.mint)}</span>
                          <span className="small">{r.causeShort ?? (r.status === "provisional" ? "Dead, provisional" : r.status === "test" ? "Devnet test token" : r.status === "alive" ? "Still trading" : "Unknown")}</span>
                        </span>
                        <span className="gy-cell">
                          <span className="fl">Died</span>
                          <span className="typed">{r.diedAt ? date(r.diedAt) : "—"}</span>
                        </span>
                        <span className="gy-cell">
                          <span className="fl">Balance</span>
                          <span className="typed">{r.amount.toLocaleString("en-US", { maximumFractionDigits: 2 })}</span>
                        </span>
                        <span className="gy-cell">
                          <span className="fl">Value now</span>
                          <span className="typed">{r.valueUsd == null ? "—" : usd(r.valueUsd)}</span>
                        </span>
                        <span className="gy-cell">
                          <span className="fl">Rent in account</span>
                          <span className="typed">{sol(r.lamports)} SOL</span>
                        </span>
                        <span className="gy-cell gy-link">{r.caseNo ? <Link href={`/case/${r.mint}`}>Case {r.caseNo}</Link> : <a href={solscan("token", r.mint, scan.cluster)} target="_blank" rel="noopener">Solscan</a>}</span>
                        {reason && (
                          <span className="gy-why small" id={`why-${r.account}`}>
                            {reason}
                            {tooValuable(r) && buriable(r) && scan.burialsEnabled && (
                              <>
                                {" "}
                                <button type="button" className="linkish" onClick={() => setOverride(new Set([...override, r.account]))}>
                                  Allow burial
                                </button>
                              </>
                            )}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}

          {(phase.k === "done" || phase.k === "error" || phase.k === "signing") && (
            <section className={`gy-result sheet ${phase.k}`} aria-live="polite">
              {phase.k === "signing" && (
                <p>
                  Sending transaction {phase.done + 1} of {phase.built.transactions.length}. Keep this tab open.
                </p>
              )}
              {phase.k === "done" && (
                <>
                  <h3>
                    Buried {phase.n} {phase.n === 1 ? "token" : "tokens"}. {sol(phase.lamports)} SOL returned to your wallet.
                  </h3>
                  <p className="small muted">Each burial is listed in the public register.</p>
                </>
              )}
              {phase.k === "error" && <p role="alert">{phase.msg}</p>}
              {"sigs" in phase && phase.sigs.length > 0 && (
                <ul>
                  {phase.sigs.map((s) => (
                    <li key={s}>
                      <a className="typed" href={solscan("tx", s, scan.cluster)} target="_blank" rel="noopener">
                        {short(s, 8)}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
              {phase.k === "done" && (
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <Link className="btn ghost small-btn" href={`/register${scan.cluster === "devnet" ? "?cluster=devnet" : ""}`}>
                    Open the burial register
                  </Link>
                  <button type="button" className="btn ghost small-btn" onClick={() => run(scan.owner, scan.cluster)}>
                    Scan again
                  </button>
                </div>
              )}
            </section>
          )}

          {sel.size > 0 && (
            <div className="bury-bar" role="region" aria-label="Burial">
              <span>
                {sel.size} selected, {sol(chosenLamports)} SOL of rent to return
              </span>
              {!canSign && <span className="small">{!conn ? "Connect the wallet that owns these accounts to bury them." : conn.account.address !== scan.owner ? "The connected wallet does not own these accounts." : "Burials run on devnet for now."}</span>}
              <button type="button" className="btn" disabled={!canSign || phase.k === "building" || phase.k === "signing"} onClick={startBurial}>
                {phase.k === "building" ? "Preparing…" : `Bury ${sel.size} ${sel.size === 1 ? "token" : "tokens"}`}
              </button>
            </div>
          )}
        </>
      )}

      <dialog ref={dialogRef} className="bury-dialog" onClose={() => phase.k === "confirm" && setPhase({ k: "idle" })} aria-labelledby="bd-h">
        {phase.k === "confirm" && (
          <div>
            <h2 id="bd-h">Bury {phase.built.steps.flat().length} tokens</h2>
            <p>
              This burns{" "}
              {phase.built.steps
                .flat()
                .slice(0, 3)
                .map((s) => s.label)
                .join(", ")}
              {phase.built.steps.flat().length > 3 ? ` and ${phase.built.steps.flat().length - 3} more` : ""}, then closes {phase.built.steps.flat().length} accounts. <b>Burning cannot be undone.</b>{" "}
              {sol(phase.built.lamportsReturned)} SOL will return to your wallet.
            </p>
            <p className="small muted">
              {phase.built.transactions.length} {phase.built.transactions.length === 1 ? "transaction" : "transactions"}, network fee about {(phase.built.feeLamportsEstimate / 1e9).toFixed(6)} SOL in total, Morgue fee none. Each was simulated on {scan?.cluster === "devnet" ? "devnet" : "mainnet"} before you see this.
            </p>
            <details>
              <summary>Every instruction, in plain words</summary>
              <ol className="small">
                {phase.built.steps.flat().flatMap((s) => s.words.map((w, i) => <li key={s.account + i}>{w}</li>))}
                <li>Write a public memo starting "morgue bury v1" and list Morgue's register address as a read-only key, so the burial appears in the register.</li>
              </ol>
            </details>
            <label className="gy-understand">
              <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />I understand burning cannot be undone
            </label>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 16 }}>
              <button type="button" className="btn" disabled={!understood} onClick={() => signAndSend(phase.built)}>
                Bury {phase.built.steps.flat().length} tokens
              </button>
              <button type="button" className="btn ghost" onClick={() => dialogRef.current?.close()}>
                Keep them
              </button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
