/**
 * Solana helpers shared by the API routes and the devnet test script:
 *  - scanTokenAccounts: getTokenAccountsByOwner for SPL Token and Token-2022 (jsonParsed), read-only
 *  - buildBurial: unsigned v0 transactions of BurnChecked + CloseAccount (8 accounts per tx), memo,
 *    the burial-register address as a read-only key on the first CloseAccount, simulated before return
 * The server never holds keys. No Approve / delegate instructions are ever built.
 */
import {
  AccountRole,
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createDefaultRpcTransport,
  createSolanaRpcFromTransport,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Address,
  type Instruction,
} from "@solana/kit";
import { getSetComputeUnitLimitInstruction, getSetComputeUnitPriceInstruction } from "@solana-program/compute-budget";
import { getAddMemoInstruction } from "@solana-program/memo";
import { getBurnCheckedInstruction, getCloseAccountInstruction, TOKEN_PROGRAM_ADDRESS } from "@solana-program/token";
import {
  getBurnCheckedInstruction as getBurnChecked2022,
  getCloseAccountInstruction as getClose2022,
  getHarvestWithheldTokensToMintInstruction,
  TOKEN_2022_PROGRAM_ADDRESS,
} from "@solana-program/token-2022";

export type Cluster = "devnet" | "mainnet-beta";

/** Free public endpoints, tried in order. A configured SOLANA_RPC_URL goes first. Morgue never sets a paid RPC. */
export function rpcUrls(cluster: Cluster): string[] {
  if (cluster === "mainnet-beta") return [process.env.SOLANA_RPC_URL, "https://api.mainnet-beta.solana.com", "https://solana-rpc.publicnode.com"].filter((u): u is string => !!u);
  return [process.env.SOLANA_DEVNET_RPC_URL, "https://api.devnet.solana.com"].filter((u): u is string => !!u);
}
export const rpcUrl = (cluster: Cluster) => rpcUrls(cluster)[0];

export class RpcUnavailable extends Error {
  kind: "rate-limited" | "timeout" | "unavailable";
  constructor(kind: RpcUnavailable["kind"]) {
    super(kind === "rate-limited" ? "The public Solana RPC is rate-limiting requests right now." : kind === "timeout" ? "The Solana RPC did not answer in time." : "The Solana RPC could not be reached.");
    this.kind = kind;
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ATTEMPT_TIMEOUT_MS = 12_000;
const TOTAL_BUDGET_MS = 40_000;

/**
 * Transport that alternates between the endpoints, retries with backoff (350 ms, 700 ms, 1.4 s), gives each
 * attempt a timeout, and stops after a total budget. Errors the node returns about the request itself
 * (a failed simulation, an unknown account) are normal JSON-RPC replies and are NOT retried.
 */
function failoverTransport(cluster: Cluster): any {
  const urls = rpcUrls(cluster);
  const transports = urls.map((url) => createDefaultRpcTransport({ url: url as any }));
  let start = 0;
  return async (config: any) => {
    const t0 = Date.now();
    let last: unknown = null;
    let kind: RpcUnavailable["kind"] = "unavailable";
    const attempts = Math.max(4, urls.length * 2);
    for (let i = 0; i < attempts; i++) {
      if (Date.now() - t0 > TOTAL_BUDGET_MS) break;
      const tr = transports[(start + i) % transports.length];
      const timeout = AbortSignal.timeout(ATTEMPT_TIMEOUT_MS);
      const signal = config.signal ? AbortSignal.any([config.signal, timeout]) : timeout;
      try {
        const r = await tr({ ...config, signal });
        start = (start + i) % transports.length; // keep using the endpoint that worked
        return r;
      } catch (e: any) {
        if (config.signal?.aborted) throw e;
        last = e;
        const msg = String(e?.message ?? e) + String(e?.cause?.message ?? "") + String(e?.context?.statusCode ?? "");
        kind = /429|rate|too many/i.test(msg) ? "rate-limited" : timeout.aborted || /abort|timeout|timed out/i.test(msg) ? "timeout" : "unavailable";
        await sleep(Math.min(1400, 350 * 2 ** Math.floor(i / urls.length)));
      }
    }
    throw new RpcUnavailable(kind);
  };
}
export const rpcFor = (cluster: Cluster): any => createSolanaRpcFromTransport(failoverTransport(cluster));

/** Rent-exempt minimum for a token account, read from the cluster (165 bytes SPL, 170 for the smallest Token-2022 account). */
export async function rentMinimums(cluster: Cluster): Promise<{ spl: number; token2022: number }> {
  const rpc = rpcFor(cluster);
  const [spl, t22] = await Promise.all([rpc.getMinimumBalanceForRentExemption(165n).send(), rpc.getMinimumBalanceForRentExemption(170n).send()]);
  return { spl: Number(spl), token2022: Number(t22) };
}

export const WSOL = "So11111111111111111111111111111111111111112";
export const STABLES = new Set(["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo"]);

export interface TokenAccount {
  pubkey: string;
  program: "spl" | "token-2022";
  mint: string;
  owner: string;
  lamports: number;
  amountRaw: string;
  decimals: number;
  uiAmount: number;
  state: string;
  closeAuthority: string | null;
  delegate: string | null;
  withheld: string | null;
  confidential: boolean;
  /** Token-2022 mint with the Pausable extension, currently paused: every burn and close fails. */
  paused?: boolean;
}

export const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export async function scanTokenAccounts(owner: string, cluster: Cluster): Promise<TokenAccount[]> {
  const rpc = rpcFor(cluster);
  const out: TokenAccount[] = [];
  const results = await Promise.all(
    (
      [
        ["spl", TOKEN_PROGRAM_ADDRESS],
        ["token-2022", TOKEN_2022_PROGRAM_ADDRESS],
      ] as const
    ).map(async ([program, pid]) => [program, (await rpc.getTokenAccountsByOwner(address(owner), { programId: pid }, { encoding: "jsonParsed", commitment: "confirmed" }).send()) as any] as const),
  );
  for (const [program, r] of results) {
    for (const a of r.value) {
      const info = a.account.data?.parsed?.info;
      if (!info) continue;
      const ext: any[] = info.extensions ?? [];
      const fee = ext.find((e) => e.extension === "transferFeeAmount");
      out.push({
        pubkey: a.pubkey,
        program,
        mint: info.mint,
        owner: info.owner,
        lamports: Number(a.account.lamports),
        amountRaw: info.tokenAmount.amount,
        decimals: info.tokenAmount.decimals,
        uiAmount: Number(info.tokenAmount.uiAmountString ?? info.tokenAmount.uiAmount ?? 0),
        state: info.state,
        closeAuthority: info.closeAuthority ?? null,
        delegate: info.delegate ?? null,
        withheld: fee?.state?.withheldAmount && fee.state.withheldAmount !== "0" ? String(fee.state.withheldAmount) : null,
        confidential: ext.some((e) => String(e.extension).toLowerCase().includes("confidential")),
        pausableAccount: ext.some((e) => e.extension === "pausableAccount"),
      } as TokenAccount & { pausableAccount?: boolean });
    }
  }
  await markPaused(rpc, out as any);
  return out;
}

/** For Token-2022 accounts whose mint has the Pausable extension, read the mint and flag the paused ones. Best effort. */
async function markPaused(rpc: any, accounts: (TokenAccount & { pausableAccount?: boolean })[]) {
  const mints = [...new Set(accounts.filter((a) => a.pausableAccount).map((a) => a.mint))];
  for (let i = 0; i < mints.length; i += 100) {
    try {
      const r: any = await rpc.getMultipleAccounts(mints.slice(i, i + 100).map((m) => address(m)), { encoding: "jsonParsed" }).send();
      r.value.forEach((m: any, k: number) => {
        const ext: any[] = m?.data?.parsed?.info?.extensions ?? [];
        const paused = ext.some((e) => e.extension === "pausableConfig" && e.state?.paused === true);
        if (paused) for (const a of accounts) if (a.mint === mints[i + k]) a.paused = true;
      });
    } catch {
      /* the simulation fallback in buildBurialResilient still catches a paused mint */
    }
  }
  for (const a of accounts) delete (a as any).pausableAccount;
}

/** Plain-English text for a failed simulation. Never raw InstructionError JSON. */
export function friendlySimError(err: unknown): { text: string; kind: "fee" | "token" | "other"; code: string | null } {
  const e: any = err;
  if (e === "InvalidAccountForFee" || e === "AccountNotFound" || e === "InsufficientFundsForFee" || e === "InsufficientFundsForRent")
    return { text: "That wallet has no devnet SOL for the network fee. Get some at faucet.solana.com, then try again.", kind: "fee", code: String(e) };
  const ie = e?.InstructionError;
  if (Array.isArray(ie)) {
    const c = ie[1];
    const custom = typeof c === "object" && c ? Number((c as any).Custom) : NaN;
    if (custom === 67) return { text: "the token's issuer has paused it", kind: "token", code: "Custom:67" };
    if (custom === 17) return { text: "the token's issuer has frozen this account", kind: "token", code: "Custom:17" };
    if (custom === 11) return { text: "the account was changed while Morgue was preparing the burial", kind: "token", code: "Custom:11" };
    return { text: "the network's test run rejected it", kind: "token", code: Number.isFinite(custom) ? `Custom:${custom}` : typeof c === "string" ? c : "InstructionError" };
  }
  return { text: "the network's test run rejected it", kind: "other", code: typeof e === "string" ? e : null };
}

export interface BurialStep {
  account: string;
  mint: string;
  label: string;
  words: string[];
  lamports: number;
}
export interface BuiltBurial {
  cluster: Cluster;
  transactions: string[]; // base64 wire, unsigned
  steps: BurialStep[][];
  lamportsReturned: number;
  feeLamportsEstimate: number;
  simulation: { ok: boolean; err: string | null; logs: string[]; code?: string | null; kind?: "fee" | "token" | "other" }[];
  /** Accounts left out because they cannot be burned right now, with a plain reason. */
  skipped?: { account: string; mint: string; label: string; reason: string }[];
  memo: string[];
}

export const ACCOUNTS_PER_TX = 8;
export const CU_LIMIT = 200_000;

/** Eligibility rules (SPEC §5.2). Returns a reason string if the account cannot be buried. */
export function ineligible(a: TokenAccount, owner: string): string | null {
  if (a.owner !== owner) return "Not owned by this wallet";
  if (a.state === "frozen") return "Frozen by the token's freeze authority: cannot be burned";
  if (a.closeAuthority && a.closeAuthority !== owner) return "Another address holds the close authority";
  if (a.confidential) return "Confidential-transfer balance: not supported";
  if (a.paused) return "Skipped: the token's issuer has paused it, so it cannot be burned right now";
  if (a.mint === WSOL) return "Wrapped SOL: unwrap it instead";
  if (STABLES.has(a.mint)) return "Stablecoin: not eligible";
  return null;
}

export async function buildBurial(opts: {
  owner: string;
  cluster: Cluster;
  accounts: TokenAccount[];
  labels?: Record<string, string>;
  register?: string | null;
  memoCases?: string[];
  priorityMicroLamports?: number;
}): Promise<BuiltBurial> {
  const rpc = rpcFor(opts.cluster);
  const owner = address(opts.owner);
  const { value: bh } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
  let micro = opts.priorityMicroLamports;
  if (micro == null) {
    try {
      const fees: any[] = (await rpc.getRecentPrioritizationFees().send()) as any;
      const xs = fees.map((f) => Number(f.prioritizationFee)).filter((x) => x > 0).sort((a, b) => a - b);
      micro = Math.min(50_000, xs.length ? xs[Math.floor(xs.length * 0.5)] : 1_000);
    } catch {
      micro = 1_000;
    }
  }
  const chunks: TokenAccount[][] = [];
  for (let i = 0; i < opts.accounts.length; i += ACCOUNTS_PER_TX) chunks.push(opts.accounts.slice(i, i + ACCOUNTS_PER_TX));
  const txs: string[] = [];
  const steps: BurialStep[][] = [];
  const sims: BuiltBurial["simulation"] = [];
  const memos: string[] = [];
  let lamports = 0;
  for (const [ci, chunk] of chunks.entries()) {
    const ixs: Instruction[] = [getSetComputeUnitLimitInstruction({ units: CU_LIMIT }), getSetComputeUnitPriceInstruction({ microLamports: BigInt(micro) })];
    const st: BurialStep[] = [];
    let registerAdded = false;
    for (const a of chunk) {
      const acct = address(a.pubkey);
      const mint = address(a.mint);
      const is22 = a.program === "token-2022";
      const label = opts.labels?.[a.mint] ?? a.mint.slice(0, 4) + "…";
      const words: string[] = [];
      if (is22 && a.withheld) {
        ixs.push(getHarvestWithheldTokensToMintInstruction({ mint, sources: [acct] }));
        words.push(`Move ${a.withheld} withheld fee units from the account to the mint (permissionless)`);
      }
      if (BigInt(a.amountRaw) > 0n) {
        const burn = is22
          ? getBurnChecked2022({ account: acct, mint, authority: owner, amount: BigInt(a.amountRaw), decimals: a.decimals })
          : getBurnCheckedInstruction({ account: acct, mint, authority: owner, amount: BigInt(a.amountRaw), decimals: a.decimals });
        ixs.push(burn as Instruction);
        words.push(`Burn ${a.uiAmount.toLocaleString("en-US")} ${label} (the whole balance)`);
      }
      let close = (is22 ? getClose2022({ account: acct, destination: owner, owner }) : getCloseAccountInstruction({ account: acct, destination: owner, owner })) as Instruction;
      if (opts.register && !registerAdded) {
        // burial register: a read-only, non-signer key so getSignaturesForAddress(register) lists every burial
        close = { ...close, accounts: [...(close.accounts ?? []), { address: address(opts.register), role: AccountRole.READONLY }] } as Instruction;
        registerAdded = true;
      }
      ixs.push(close);
      words.push(`Close the ${label} account and return ${(a.lamports / 1e9).toFixed(6)} SOL of rent to your wallet`);
      lamports += a.lamports;
      st.push({ account: a.pubkey, mint: a.mint, label, words, lamports: a.lamports });
    }
    const memo = `morgue bury v1${opts.memoCases?.length ? ` cases=${opts.memoCases.slice(ci * ACCOUNTS_PER_TX, ci * ACCOUNTS_PER_TX + ACCOUNTS_PER_TX).join(",")}` : ""} n=${chunk.length}`;
    ixs.push(getAddMemoInstruction({ memo }));
    memos.push(memo);
    const msg = pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayer(owner, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(bh, m),
      (m) => appendTransactionMessageInstructions(ixs, m),
    );
    const tx = compileTransaction(msg);
    const wire = getBase64EncodedWireTransaction(tx);
    const sim: any = await rpc.simulateTransaction(wire, { encoding: "base64", sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed" }).send();
    const rawErr = sim.value.err ? JSON.parse(JSON.stringify(sim.value.err, (_, v) => (typeof v === "bigint" ? v.toString() : v))) : null;
    const fe = rawErr ? friendlySimError(rawErr) : null;
    sims.push({ ok: !rawErr, err: fe ? fe.text : null, logs: [], code: fe?.code ?? null, kind: fe?.kind });
    txs.push(wire);
    steps.push(st);
  }
  const feeLamportsEstimate = chunks.length * (5000 + Math.ceil((CU_LIMIT * (micro ?? 0)) / 1e6));
  return { cluster: opts.cluster, transactions: txs, steps, lamportsReturned: lamports, feeLamportsEstimate, simulation: sims, memo: memos };
}

/**
 * buildBurial that survives a poison-pill account. If a batch fails simulation, each of its accounts is simulated alone;
 * the ones that fail (paused mint, frozen by the issuer, ...) are dropped with a plain reason and the rest are rebuilt.
 * If every probe fails the same way for a wallet-level reason (no SOL for the fee) the original result is returned.
 */
export async function buildBurialResilient(opts: Parameters<typeof buildBurial>[0]): Promise<BuiltBurial> {
  let accounts = opts.accounts;
  let cases = opts.memoCases;
  const skipped: NonNullable<BuiltBurial["skipped"]> = [];
  for (let round = 0; round < 3; round++) {
    const built = accounts.length ? await buildBurial({ ...opts, accounts, memoCases: cases }) : ({ cluster: opts.cluster, transactions: [], steps: [], lamportsReturned: 0, feeLamportsEstimate: 0, simulation: [], memo: [] } as BuiltBurial);
    const bad = built.simulation.map((s, i) => (s.ok ? -1 : i)).filter((i) => i >= 0);
    if (!bad.length) return { ...built, skipped };
    if (built.simulation.some((s) => !s.ok && s.kind === "fee")) return { ...built, skipped };
    const failing = new Map<string, string>();
    for (const ci of bad) {
      for (const a of accounts.slice(ci * ACCOUNTS_PER_TX, ci * ACCOUNTS_PER_TX + ACCOUNTS_PER_TX)) {
        const one = await buildBurial({ ...opts, accounts: [a], memoCases: undefined });
        if (!one.simulation[0].ok) failing.set(a.pubkey, one.simulation[0].err ?? "the network's test run rejected it");
      }
    }
    if (!failing.size) return { ...built, skipped }; // the batch fails only together: report it as it is
    for (const a of accounts) {
      if (failing.has(a.pubkey)) skipped.push({ account: a.pubkey, mint: a.mint, label: opts.labels?.[a.mint] ?? a.mint.slice(0, 4) + "…", reason: `Skipped: ${failing.get(a.pubkey)}` });
    }
    const keep = accounts.map((a) => !failing.has(a.pubkey));
    cases = cases?.filter((_, i) => keep[i]);
    accounts = accounts.filter((_, i) => keep[i]);
  }
  const last = accounts.length ? await buildBurial({ ...opts, accounts, memoCases: cases }) : ({ cluster: opts.cluster, transactions: [], steps: [], lamportsReturned: 0, feeLamportsEstimate: 0, simulation: [], memo: [] } as BuiltBurial);
  return { ...last, skipped };
}

export async function sendSigned(cluster: Cluster, base64: string) {
  const rpc = rpcFor(cluster);
  const sig = await rpc.sendTransaction(base64 as any, { encoding: "base64", preflightCommitment: "confirmed", skipPreflight: false }).send();
  for (let i = 0; i < 40; i++) {
    const st: any = await rpc.getSignatureStatuses([sig]).send();
    const s = st.value[0];
    if (s?.err) return { signature: sig, ok: false, err: JSON.stringify(s.err) };
    if (s && (s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized")) return { signature: sig, ok: true, err: null };
    await new Promise((r) => setTimeout(r, 1000));
  }
  return { signature: sig, ok: false, err: "Not confirmed within 40 seconds. Check the transaction link before retrying." };
}

export type { Address };
