import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CAUSES, CONDITIONS, MECHANISMS, RULES_VERSION, type CauseCode } from "@/core/causes";
import { CAUSE_KEYS, INDICATORS, PRIOR } from "@/core/rules/classify";
import { T } from "@/core/rules/features";
import { DocsSelect } from "@/components/DocsSelect";
import { causeVarOf } from "@/components/CaseBits";
import { getIndex } from "@/server/data";
import "../docs.css";

const SECTIONS = [
  { slug: "", title: "Method" },
  { slug: "causes", title: "Causes" },
  { slug: "validation", title: "Validation" },
  { slug: "sources", title: "Evidence sources" },
  { slug: "api", title: "Requesting a record" },
  { slug: "limits", title: "What the coroner cannot see" },
  { slug: "corrections", title: "Corrections" },
  { slug: "changelog", title: "Changelog" },
];

export function generateStaticParams() {
  return SECTIONS.map((s) => ({ slug: s.slug ? [s.slug] : [] }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug?: string[] }> }): Promise<Metadata> {
  const { slug } = await params;
  const s = SECTIONS.find((x) => x.slug === (slug?.[0] ?? ""));
  return { title: s ? `The coroner's manual: ${s.title.toLowerCase()}` : "The coroner's manual" };
}

const ENDPOINTS: [string, string, string, string][] = [
  ["/onchain/pools/megafilter", "networks=solana, dexes, sort=pool_created_at_desc, pool_created_hour_min/max, holder_count_min=300", "pool address, base and quote token, created time", "Enumerate the cohort one creation day at a time (1 to 5 calls per day and DEX)"],
  ["/onchain/networks/solana/tokens/multi/{≤30 mints}", "include_inactive_source=true, include=top_pools", "total_reserve_in_usd, last_trade_timestamp, launchpad_details, symbol, name", "Death test and origin (1 call per 30 tokens); also unknown mints in a wallet scan"],
  ["/onchain/networks/solana/tokens/{mint}/top_traders", "traders=max, include_address_label=true", "realized_pnl_usd, total_buy/sell_usd, total_buy_count, average_buy_price_usd, label", "Notability (money in) and who profited (1 call)"],
  ["/onchain/networks/solana/pools/{pool}/ohlcv/day", "limit=1000, include_empty_intervals=false", "close, volume", "Peak, last real trading day, 14-day volume (1 to 2 calls)"],
  ["/onchain/networks/solana/pools/{pool}/ohlcv/minute", "aggregate=1, limit=1000, before_timestamp", "close, volume", "Time of collapse to the minute (1 to 3 calls)"],
  ["/onchain/networks/solana/tokens/{mint}/info", "—", "developer_address, developer_holding_percentage, mint/freeze authority, launchpad_details, is_nsfw", "Developer attribution, conditions X2 to X4, graduation time (1 call)"],
  ["/onchain/networks/solana/tokens/{mint}/holders_chart", "days=max", "weekly holder counts", "Notability (peak holders) and holders left at death (1 call)"],
  ["/onchain/networks/solana/pools/{pool}/liquidity_events", "per_page=50, cursor", "kind, tx_from_address, quote_token_amount, volume_in_usd, tx_hash", "Withdrawals, remover, evidence transactions (1 to 4 calls)"],
  ["/onchain/networks/solana/pools/{pool}", "include_composition=true", "quote_token_balance", "Removal share: what was left after the removals (1 call, only when removals exist)"],
  ["/onchain/networks/solana/tokens/{mint}/trades/range", "from, to, trade_volume_in_usd_greater_than=500, per_page=100, cursor", "tx_from_address, kind, volume_in_usd", "Collapse-window sellers for fast deaths (1 to 3 calls)"],
  ["/coins/solana/market_chart", "vs_currency=usd, days=240, interval=daily", "daily SOL price", "Condition X1 and the weekly SOL line (1 call per run)"],
  ["/onchain/wallets/{address}/pnl", "networks=solana", "per-token total_buy_usd, total_sell_usd", "Your graveyard: what you put in and took out (1 call per scan)"],
  ["/key", "—", "monthly credits used and remaining", "Budget guard at the start and end of every run"],
];

function Method({ n }: { n: number }) {
  return (
    <>
      <h1>The coroner's manual</h1>
      <p>
        Morgue examines notable dead Solana tokens and records how each died (the mechanism), what most probably caused it (the underlying cause, with a probability or
        "undetermined"), when, and which wallets realized the profit. {n} deaths are on record under rules v{RULES_VERSION}.
      </p>
      <h2>Lineage</h2>
      <p>
        The method borrows from verbal autopsy, the WHO practice for assigning a cause of death when no doctor was present: each death gets a probability for each cause from a
        published table of indicators, and population cause fractions are reported with intervals, because they are more reliable than any single call. The certificate copies
        the structure of the US Standard Certificate of Death: Part I (a) immediate cause, (b) underlying cause; Part II contributing conditions; and a manner of death, which
        Morgue always leaves as "not determined", because it reports mechanisms, not intent.
      </p>
      <h2>Cohort</h2>
      <ul>
        <li>Population: tokens whose pool was created on PumpSwap or Meteora DAMM v2 between 16 May and 15 Nov 2026 (liquidity events exist from May 2026; at least 14 days to observe death), quoted in SOL, USDC or USDT.</li>
        <li>Notable: the 50 most profitable wallets put in at least ${T.notableMoneyInUsd.toLocaleString("en-US")}, and the holders chart once reached {T.notableHoldersPeak} holders.</li>
        <li>
          Dead: under ${T.deadReserveUsd.toLocaleString("en-US")} of liquidity across all pools and under ${T.deadRecentVolumeUsd.toLocaleString("en-US")} traded in 14 days; or no day
          with volume of at least max($100, 0.5% of the peak day) in 14 days and under ${T.deadQuietReserveUsd.toLocaleString("en-US")} left.
        </li>
        <li>Held: deaths less than {T.holdMinHours} hours before the snapshot are held, because Coingecko's beta endpoints lag fresh deaths.</li>
        <li>Preliminary sample: one creation day in seven, up to 100 pools per day and DEX with at least 300 holders in the megafilter. The full cohort walks every day.</li>
      </ul>
      <h2>Time of death</h2>
      <p>
        The first one-minute close at or under {T.collapseFraction * 100}% of the peak close after which no close exceeds {T.recoveryCeiling * 100}% of the peak. Closes, not
        candle lows: thin pools print absurd wicks. For drained pools, the time of the largest liquidity removal. Without a 90% fall, the last day of real trading. A death read from daily candles is timed at the end of that UTC day, and never before the pool was created. The last
        recorded trade is shown separately and labelled as possibly a bot, because dust bots keep touching dead pools.
      </p>
      <h2>Mechanisms, Part I (a)</h2>
      <ul>
        {Object.values(MECHANISMS).map((m) => (
          <li key={m.name}>
            <b>{m.name}.</b> {m.plain}
          </li>
        ))}
      </ul>
      <h2>Underlying cause, Part I (b)</h2>
      <p>
        P(cause | indicators) is proportional to prior(cause) times the product of P(indicator | cause) over the indicators that could be computed. A cause is "probable" at 0.60,
        "possible" from 0.40 (the two most likely are listed), otherwise undetermined. If an indicator a cause depends on is missing, the case is undetermined and says what was
        missing. The full table is on the <Link href="/docs/causes">causes</Link> page.
      </p>
      <h2>Population fractions</h2>
      <p>
        A cause fraction is the mean of the individual probabilities across deaths, with undetermined cases counted as U. Intervals are 95% bootstrap intervals over tokens
        (2,000 resamples, fixed seed). After validation, a calibrated fraction corrected with the gold-set misclassification matrix will be shown next to the raw one.
      </p>
    </>
  );
}

async function Causes() {
  const idx = await getIndex();
  const example = (c: CauseCode) => idx.cases.filter((x) => x.code === c && x.status === "probable").sort((a, b) => (b.p ?? 0) - (a.p ?? 0) || b.moneyIn - a.moneyIn)[0];
  return (
    <>
      <h1>Causes</h1>
      <p>Seven underlying causes and an honest "undetermined". Each is a form card: what it means, the indicators that drive it, and a real case from the register.</p>
      {CAUSE_KEYS.map((c) => {
        const ex = example(c);
        const drivers = INDICATORS.filter((i) => i.p[c] >= 0.85 || i.p[c] <= 0.05);
        return (
          <section className="formcard" key={c} style={{ ["--cause" as any]: causeVarOf(c) }}>
            <header>
              <b>{c}</b>
              <span>Criteria for {CAUSES[c].name}</span>
            </header>
            <div>
              <p>{CAUSES[c].plain}</p>
              <p className="small">
                <b>Strongest indicators:</b> {drivers.map((d) => `${d.label.toLowerCase()} (${d.p[c] >= 0.85 ? "expected" : "rarely seen"}, ${d.p[c]})`).join("; ")}. Prior {PRIOR[c]}.
              </p>
              <p className="small" style={{ marginBottom: 0 }}>
                {ex ? (
                  <>
                    Example: <Link href={`/case/${ex.mint}`}>case {ex.caseNo}, ${ex.symbol}</Link> ({(ex.p ?? 0).toFixed(2)}).
                  </>
                ) : (
                  "No probable example in the register yet."
                )}
              </p>
            </div>
          </section>
        );
      })}
      <h2>The probability table, rules v{RULES_VERSION}</h2>
      <p className="small">P(indicator met | cause). Hand-set from the December spikes; version 2 will be estimated on the training half of the gold set.</p>
      <div className="scroll-x">
        <table className="table">
          <thead>
            <tr>
              <th>Indicator</th>
              {CAUSE_KEYS.map((c) => (
                <th key={c} className="r">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <i>Prior</i>
              </td>
              {CAUSE_KEYS.map((c) => (
                <td key={c} className="r">
                  {PRIOR[c]}
                </td>
              ))}
            </tr>
            {INDICATORS.map((i) => (
              <tr key={i.id}>
                <td>
                  {i.id}. {i.label}
                  <br />
                  <span className="small muted">{i.source}</span>
                </td>
                {CAUSE_KEYS.map((c) => (
                  <td key={c} className="r">
                    {i.p[c]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2>Contributing conditions, Part II</h2>
      <ul>
        {Object.entries(CONDITIONS).map(([k, v]) => (
          <li key={k}>
            <b>{k}</b> {v}.{k === "X6" ? " Not checked in the preliminary run." : ""}
          </li>
        ))}
      </ul>
      <h2>Known failure modes</h2>
      <ul>
        <li>Compound deaths (liquidity withdrawn and pre-held supply sold in the same minutes) split their probability and often land on "possible".</li>
        <li>"No purchase recorded" may mean tokens bought on the bonding curve before graduation rather than received by transfer. We test this on Solscan for a sample before v1.0 and rename the cause if needed.</li>
        <li>Fast crowd exits with incomplete trade pages (over 300 large sells) undercount sellers.</li>
      </ul>
    </>
  );
}

function Validation() {
  return (
    <>
      <h1>Validation</h1>
      <p>How we check the classifier against people, and what we will publish whatever it shows.</p>
      <h2>Gold set</h2>
      <ul>
        <li>120 cases: 100 drawn from the register by a seeded script, about 15 per predicted cause including undetermined, plus up to 20 public cases inside the window whose mints resolve on Solscan.</li>
        <li>Two raters label each case from an evidence packet (minute chart, liquidity events, top traders, collapse-window sells, Solscan links) without seeing Morgue's verdict, using a one-page codebook.</li>
        <li>An AI rater labels the same packets blind, as a third, clearly marked opinion; it never replaces the human labels.</li>
        <li>The packet builder imports none of the classifier's code, so the evidence cannot leak the verdict.</li>
      </ul>
      <h2>Pre-registration</h2>
      <p>Rules v1, the codebook and the seeded split are committed before labelling. Thresholds and the probability table are tuned on 60 training cases only. The 60 held-out cases are scored once, and that run is published first, misses first. Any later change is listed under the table with its re-score.</p>
      <h2>Published metrics</h2>
      <ul>
        <li>The confusion matrix across causes, with sensitivity and positive predictive value per cause.</li>
        <li>Cause-fraction accuracy (Murray et al.): 1 − Σ|true − predicted| / (2 (1 − min true)).</li>
        <li>Share undetermined, and Cohen's kappa between the raters.</li>
      </ul>
      <h2>Status</h2>
      <p>The labelling kit is ready and no labels exist yet. No accuracy figure is shown anywhere until the held-out run is scored.</p>
    </>
  );
}

function Sources() {
  return (
    <>
      <h1>Evidence sources</h1>
      <p>
        Every Coingecko endpoint Morgue calls, with the fields it reads. All calls are server-side through one client with a request gate (at most 100 requests a minute for
        Morgue), backoff on rate limits, a request cache and a call ledger. Raw responses are never published; the public dataset holds derived records only.
      </p>
      <div className="scroll-x">
        <table className="table">
          <thead>
            <tr>
              <th>Endpoint</th>
              <th>Parameters</th>
              <th>Fields used</th>
              <th>Purpose and calls per case</th>
            </tr>
          </thead>
          <tbody>
            {ENDPOINTS.map((e) => (
              <tr key={e[0]}>
                <td className="typed" style={{ fontSize: 14 }}>
                  {e[0]}
                </td>
                <td className="small">{e[1]}</td>
                <td className="small">{e[2]}</td>
                <td className="small">{e[3]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2>Solana</h2>
      <ul>
        <li>getTokenAccountsByOwner for SPL Token and Token-2022 (jsonParsed): the wallet scan, read only.</li>
        <li>Burial: BurnChecked plus CloseAccount per account, 8 accounts per v0 transaction, compute budget, a memo, and the register address as a read-only key. Simulated before signing.</li>
        <li>getSignaturesForAddress on the register address: the burial register, read from chain with no database.</li>
      </ul>
      <p className="attribution">
        <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener">
          Data provided by Coingecko
        </a>
        . <a href="https://www.geckoterminal.com" target="_blank" rel="noopener">On-chain data provided by GeckoTerminal</a>.
      </p>
    </>
  );
}

function Api() {
  return (
    <>
      <h1>Requesting a record</h1>
      <p>The register is public. Records are served as JSON with the same fields as the case file.</p>
      <h2>Request specimen</h2>
      <pre className="specimen">GET /api/v1/death/{"{mint}"}</pre>
      <h2>Response specimen (abridged)</h2>
      <pre className="specimen">{`{
  "caseNo": "26-0042",
  "mint": "…",
  "symbol": "…",
  "diedAt": 1790000000,
  "mechanism": "rapid",
  "verdict": { "code": "P", "status": "probable", "posterior": { "P": 0.91, "E": 0.05 } },
  "conditions": ["X8"],
  "money": { "in": 81234, "out": 60211, "profit": 41022, "loss": 30190, "traders": 50 },
  "hash": "sha256 of the certificate",
  "attribution": "Data provided by Coingecko"
}`}</pre>
      <h2>Errors</h2>
      <ul>
        <li>400: not a Solana address.</li>
        <li>404: no record for this mint. It may be alive, below notability, or outside the cohort.</li>
      </ul>
      <h2>Limits</h2>
      <p>Free: 100 lookups a day with attribution. Higher limits, bulk lookups and a daily feed of new deaths are on the <Link href="/pricing">pricing page</Link>.</p>
    </>
  );
}

function Limits() {
  return (
    <>
      <h1>What the coroner cannot see</h1>
      <ul>
        <li>Only the 50 most profitable wallets per token. Profit and money-in totals are lower bounds.</li>
        <li>Money in includes round-trip wallets (20 or more buys and sells with totals within 3%), which are volume, not investment. Rules v1.1 will drop them from the notability test.</li>
        <li>Tickers and names are printed as the launcher set them, except slurs, which are withheld to their first letter. The mint address stays the identifier.</li>
        <li>Top traders, holders and the holders chart are beta endpoints and lag fresh deaths by days. Deaths under 72 hours old are held.</li>
        <li>Initial pool deposits are not liquidity events, so the share removed is measured against what was left afterwards, and only when the price froze.</li>
        <li>Developer addresses are sometimes shared across unrelated tokens. A shared address downgrades a developer call to "possible" and never decides a cause alone.</li>
        <li>Pools on Raydium LaunchLab, CPMM and DLMM are not tracked for liquidity events; tokens whose main pool is there are not in the cohort.</li>
        <li>Wash trading inflates volume. We flag it (X7) when peak daily volume is 10 times the money put in, and exclude staged pools where one wallet added and removed all liquidity within 48 hours with almost no profit taken.</li>
        <li>Dust bots keep trading dead pools. Time of death never uses the last trade.</li>
        <li>The megafilter's holder count is not today's count; it is used only as a coarse prefilter.</li>
        <li>The preliminary report samples one creation day in seven. Copycat names (X6) are not yet checked.</li>
        <li>Wallet scans show the first 300 fungible token accounts.</li>
      </ul>
    </>
  );
}

function Corrections() {
  return (
    <>
      <h1>Corrections</h1>
      <p>
        Every case file lists wallets with what Coingecko reports they bought, sold and realized. These are onchain facts, not findings of wrongdoing, and the words on the page
        describe mechanisms, never intent.
      </p>
      <h2>If you control an address on a case file</h2>
      <ol>
        <li>Email the case number and the address. A signed message from the address (Sign-In with Solana) is coming; until then we reply with a message to sign.</li>
        <li>The case gets a visible "Disputed by the address owner" note within a day, and a human review within 72 hours.</li>
        <li>Data errors are fixed and listed in the changelog with the date.</li>
      </ol>
    </>
  );
}

function Changelog() {
  return (
    <>
      <h1>Changelog</h1>
      <ul>
        <li>
          <b>2 Dec 2026, rules v1.0, report v0.1 preliminary.</b> First run on a sample of one creation day in seven (16 May to 15 Nov 2026). Classifier, certificate, register, graveyard and devnet
          burials.
        </li>
      </ul>
    </>
  );
}

export default async function Docs({ params }: { params: Promise<{ slug?: string[] }> }) {
  const { slug } = await params;
  const cur = slug?.[0] ?? "";
  if (!SECTIONS.some((s) => s.slug === cur) || (slug?.length ?? 0) > 1) notFound();
  const idx = await getIndex();
  return (
    <div className="wrap">
      <div className="binder">
        <nav className="tabs" aria-label="The coroner's manual">
          {SECTIONS.map((s) => (
            <Link key={s.slug} href={`/docs${s.slug ? "/" + s.slug : ""}`} aria-current={s.slug === cur ? "page" : undefined}>
              {s.title}
            </Link>
          ))}
        </nav>
        <article className="binder-sheet">
          <DocsSelect items={SECTIONS} current={cur} />
          {cur === "" && <Method n={idx.cases.length} />}
          {cur === "causes" && <Causes />}
          {cur === "validation" && <Validation />}
          {cur === "sources" && <Sources />}
          {cur === "api" && <Api />}
          {cur === "limits" && <Limits />}
          {cur === "corrections" && <Corrections />}
          {cur === "changelog" && <Changelog />}
        </article>
      </div>
    </div>
  );
}
