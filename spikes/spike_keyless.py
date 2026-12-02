"""Morgue spike (Dec 2 2026): keyless GeckoTerminal public API on a sample of dead tokens.

Sample source: LaunchLens memelaunch_v1 (CC BY 4.0, github.com/tekun/launchlens) graduations
Oct 16 - Nov 30 2026, joined with its Dec 1 cohort snapshot; plus fresh deaths seen on Dec 2.
Writes raw responses to spikes/raw/ (gitignored later; derived summary only is published).
Usage: python -I spike_keyless.py <launchlens_data_dir>
"""
import csv, gzip, json, os, sys, time, urllib.request, urllib.error

G = "https://api.geckoterminal.com/api/v2"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "raw")
os.makedirs(OUT, exist_ok=True)
SPACING = 2.6
_last = [0.0]
calls = [0]


def get(path, name):
    fp = os.path.join(OUT, name)
    if os.path.exists(fp):
        return json.load(open(fp, encoding="utf8"))
    for attempt in range(6):
        wait = _last[0] + SPACING - time.time()
        if wait > 0:
            time.sleep(wait)
        _last[0] = time.time()
        calls[0] += 1
        req = urllib.request.Request(G + path, headers={"accept": "application/json", "user-agent": "morgue-spike/0.1"})
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                body = json.loads(r.read())
            json.dump(body, open(fp, "w", encoding="utf8"))
            return body
        except urllib.error.HTTPError as e:
            if e.code == 429:
                time.sleep(15 * (attempt + 1))
                continue
            body = {"_http_error": e.code, "_body": e.read().decode("utf8", "replace")[:500]}
            json.dump(body, open(fp, "w", encoding="utf8"))
            return body
    return {"_http_error": 429}


def f(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


def main(ddir):
    a = {r["mint"]: r for r in csv.DictReader(gzip.open(os.path.join(ddir, "memelaunch_v1.csv.gz"), "rt", encoding="utf8"))}
    b = {r["mint"]: r for r in csv.DictReader(gzip.open(os.path.join(ddir, "cohort_snapshot.csv.gz"), "rt", encoding="utf8"))}
    dead = []
    for m, r in a.items():
        s = b.get(m)
        if not s or s["found"] != "1":
            continue
        if (f(s["reserve_usd"]) or 0) < 1000 and (f(s["vol24h_usd"]) or 0) == 0:
            dead.append((max(f(r["mcap"]) or 0, f(r["fdv"]) or 0), r["launchpad"], m, r))
    dead.sort(reverse=True)
    pick = [d for d in dead if d[1] == "pump.fun"][:22] + [d for d in dead if d[1] == "met-dbc"][:4] + [d for d in dead if d[1] == "bags.fun"][:2] + [d for d in dead if d[1] == "raydium-launchlab"][:2]
    sample = [{"mint": m, "pool": r["pool"], "symbol": r["symbol"], "launchpad": lp, "grad_time_utc": r["grad_time_utc"],
               "liq_at_grad": f(r["liq"]), "mcap_at_grad": f(r["mcap"]), "dev_wallet": r["dev_wallet"],
               "time_to_grad_s": f(r["time_to_grad_s"]), "dev_mints": f(r["dev_mints"]), "token_program": r["token_program"]}
              for _, lp, m, r in pick]
    # fresh death seen Dec 2 on the PumpSwap volume board
    sample.append({"mint": "3MonsYjUzqaqVPjL64qYQtdn1KHuTLtynvHJMeD5dVwu", "pool": "GUWkEzDVFeKz8ksSxEJ2AWoKSPAwsJYaVf5vy9JTwEHa",
                   "symbol": "EMBER", "launchpad": "unknown", "grad_time_utc": None})
    json.dump(sample, open(os.path.join(OUT, "_sample.json"), "w"), indent=1)

    # one multi call per 30 mints, with last_trade_timestamp
    mints = [s["mint"] for s in sample]
    for i in range(0, len(mints), 30):
        get(f"/networks/solana/tokens/multi/{','.join(mints[i:i+30])}?include_inactive_source=true", f"multi_{i}.json")
    for s in sample:
        m, p = s["mint"], s["pool"]
        get(f"/networks/solana/tokens/{m}/info", f"info_{m}.json")
        get(f"/networks/solana/pools/{p}?include=dex", f"pool_{p}.json")
        get(f"/networks/solana/pools/{p}/ohlcv/day?limit=1000", f"day_{p}.json")
        get(f"/networks/solana/tokens/{m}/pools", f"tokpools_{m}.json")
    # minute candles ending at the last trade
    for s in sample:
        p = s["pool"]
        d = json.load(open(os.path.join(OUT, f"day_{p}.json"), encoding="utf8"))
        lst = (d.get("data") or {}).get("attributes", {}).get("ohlcv_list") or []
        if not lst:
            continue
        last_day = max(c[0] for c in lst)
        get(f"/networks/solana/pools/{p}/ohlcv/minute?aggregate=1&limit=1000&before_timestamp={last_day + 86400}", f"min_{p}.json")
        get(f"/networks/solana/pools/{p}/ohlcv/hour?aggregate=1&limit=1000&before_timestamp={last_day + 86400}", f"hour_{p}.json")
    print("calls", calls[0])


if __name__ == "__main__":
    main(sys.argv[1])
