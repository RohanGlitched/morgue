"""Morgue spike (Dec 2 2026): Analyst-plan Coingecko onchain endpoints on the spike sample.

Reads COINGECKO_API_KEY from ../../.env.local (never printed, never written).
Raw responses go to spikes/raw_pro/ (not for publication; derived summaries only).
Usage: python -I spike_pro.py <phase>   phases: key, enum, autopsy, wallet
"""
import json, os, sys, time, urllib.request, urllib.error, urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
ENV = os.path.join(HERE, "..", "..", ".env.local")
OUT = os.path.join(HERE, "raw_pro")
os.makedirs(OUT, exist_ok=True)
BASE = "https://pro-api.coingecko.com/api/v3"
KEY = None
for line in open(ENV, encoding="utf8"):
    if line.startswith("COINGECKO_API_KEY="):
        KEY = line.split("=", 1)[1].strip().strip('"')
assert KEY, "no key"
calls = [0]
LOG = open(os.path.join(HERE, "spike_pro_calls.log"), "a", encoding="utf8")


def get(path, name, force=False):
    fp = os.path.join(OUT, name)
    if os.path.exists(fp) and not force:
        return json.load(open(fp, encoding="utf8"))
    for attempt in range(5):
        time.sleep(0.15)  # ~400 rpm ceiling, well under 500
        calls[0] += 1
        t0 = time.time()
        req = urllib.request.Request(BASE + path, headers={"accept": "application/json", "x-cg-pro-api-key": KEY})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                body = json.loads(r.read())
                code = r.status
        except urllib.error.HTTPError as e:
            code = e.code
            if code == 429:
                time.sleep(5 * (attempt + 1))
                continue
            body = {"_http_error": code, "_body": e.read().decode("utf8", "replace")[:600]}
        LOG.write(f"{time.strftime('%H:%M:%S')} {code} {int((time.time()-t0)*1000)}ms {path[:160]}\n")
        json.dump(body, open(fp, "w", encoding="utf8"))
        return body
    return {"_http_error": 429}


def key():
    b = get("/key", f"key_{int(time.time())}.json", force=True)
    print(b)


def enum():
    # 1) megafilter: does it return dead pools? slice by creation age
    q = lambda **kw: urllib.parse.urlencode(kw)
    for dex in ["pumpswap", "meteora-damm-v2"]:
        for (lo, hi) in [(24 * 30, 24 * 31), (24 * 120, 24 * 121), (24 * 200, 24 * 201)]:
            for extra, tag in [({}, "all"), ({"reserve_in_usd_max": 1000}, "dead")]:
                p = "/onchain/pools/megafilter?" + q(networks="solana", dexes=dex, sort="pool_created_at_desc",
                                                    pool_created_hour_min=lo, pool_created_hour_max=hi, page=1, **extra)
                get(p, f"mf_{dex}_{lo}_{tag}_p1.json")
        # deep pages for one day slice
        for pg in [2, 5, 10, 25]:
            p = "/onchain/pools/megafilter?" + q(networks="solana", dexes=dex, sort="pool_created_at_desc",
                                                pool_created_hour_min=24 * 30, pool_created_hour_max=24 * 31, page=pg)
            get(p, f"mf_{dex}_720_all_p{pg}.json")
        # notability prefilter: fdv floor can't see past peaks; test fdv_usd_max small + tx filters
    # 2) categories
    get("/onchain/categories?page=1&sort=h24_volume_usd_desc", "cats_p1.json")
    get("/onchain/categories/pump-fun/pools?page=1&sort=pool_created_at_desc", "cat_pumpfun_p1.json")
    get("/onchain/categories/pump-fun/pools?page=200&sort=pool_created_at_desc", "cat_pumpfun_p200.json")
    # 3) dex pools deep pages (Analyst unlimited pages?)
    get("/onchain/networks/solana/dexes/pumpswap/pools?page=50&sort=h24_tx_count_desc", "dexpools_pumpswap_p50.json")
    get("/onchain/networks/solana/dexes/pumpswap/pools?page=2000&sort=h24_tx_count_desc", "dexpools_pumpswap_p2000.json")
    get("/onchain/networks/solana/new_pools?page=10", "newpools_p10.json")
    get("/onchain/networks/solana/new_pools?page=200", "newpools_p200.json")


def autopsy():
    sample = json.load(open(os.path.join(HERE, "raw", "_sample_all.json"), encoding="utf8"))
    for s in sample:
        m, p = s["mint"], s["pool"]
        # liquidity events, all pages
        cur, i = None, 0
        while True:
            path = f"/onchain/networks/solana/pools/{p}/liquidity_events?per_page=50" + (f"&cursor={urllib.parse.quote(cur)}" if cur else "")
            b = get(path, f"le_{p}_{i}.json")
            cur = (b.get("meta") or {}).get("next_cursor")
            i += 1
            if not cur or i >= 3:
                break
        get(f"/onchain/networks/solana/tokens/{m}/top_traders?traders=max&include_address_label=true", f"tt_{m}.json")
        get(f"/onchain/networks/solana/tokens/{m}/top_holders?holders=40&include_pnl_details=true", f"th_{m}.json")
        get(f"/onchain/networks/solana/tokens/{m}/holders_chart?days=max", f"hc_{m}.json")
        get(f"/onchain/networks/solana/tokens/{m}/info", f"info_{m}.json")
        get(f"/onchain/networks/solana/pools/{p}/ohlcv/day?limit=1000&include_empty_intervals=false", f"day_{p}.json")


def death_window():
    """Big trades in the 6 h before the last active candle, per sample token."""
    sample = json.load(open(os.path.join(HERE, "raw", "_sample_all.json"), encoding="utf8"))
    for s in sample:
        m, p = s["mint"], s["pool"]
        d = get(f"/onchain/networks/solana/pools/{p}/ohlcv/day?limit=1000&include_empty_intervals=false", f"day_{p}.json")
        lst = ((d.get("data") or {}).get("attributes") or {}).get("ohlcv_list") or []
        if not lst:
            continue
        # peak volume day = likely death day for fast deaths
        peak = max(lst, key=lambda c: c[5])
        get(f"/onchain/networks/solana/pools/{p}/ohlcv/minute?aggregate=1&limit=1000&before_timestamp={peak[0] + 86400}", f"min_{p}.json")
        frm = time.strftime("%Y-%m-%dT%H:%M", time.gmtime(peak[0]))
        to = time.strftime("%Y-%m-%dT%H:%M", time.gmtime(peak[0] + 86400 * 2 - 60))
        get(f"/onchain/networks/solana/tokens/{m}/trades/range?from={frm}&to={to}&trade_volume_in_usd_greater_than=1000&per_page=100",
            f"trades_{m}.json")


def wallet(addr):
    get(f"/onchain/wallets/{addr}/pnl?networks=solana&per_page=100", f"wpnl_{addr}.json")
    get(f"/onchain/wallets/{addr}/balances?networks=solana&per_page=50", f"wbal_{addr}.json")
    get(f"/onchain/networks/solana/wallets/{addr}/trades", f"wtrades_{addr}.json")


if __name__ == "__main__":
    ph = sys.argv[1]
    if ph == "key":
        key()
    elif ph == "enum":
        enum()
    elif ph == "autopsy":
        autopsy()
    elif ph == "death":
        death_window()
    elif ph == "wallet":
        wallet(sys.argv[2])
    print("calls this run", calls[0])
