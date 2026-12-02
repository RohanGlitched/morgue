"""Morgue spike analysis: apply draft cause-of-death rules v0 to the spike sample (no new calls
except one SOL price history call). Prints a per-token table and writes spikes/autopsy_v0.json
(derived features only, no raw responses).
"""
import json, os, statistics, time, glob

HERE = os.path.dirname(os.path.abspath(__file__))
RP = os.path.join(HERE, "raw_pro")
exec(open(os.path.join(HERE, "spike_pro.py"), encoding="utf8").read().split("if __name__")[0])


def load(name):
    fp = os.path.join(RP, name)
    return json.load(open(fp, encoding="utf8")) if os.path.exists(fp) else None


def fl(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


sol = get("/coins/solana/market_chart?vs_currency=usd&days=240&interval=daily", "sol_240d.json")
solp = {int(t // 1000 // 86400): p for t, p in sol.get("prices", [])}


def sol_drawdown(day):  # worst 7-day SOL return ending within +-3 days of `day`
    worst = 0.0
    for d in range(day - 3, day + 4):
        a, b = solp.get(d - 7), solp.get(d)
        if a and b:
            worst = min(worst, b / a - 1)
    return worst


sample = json.load(open(os.path.join(HERE, "raw", "_sample_all.json"), encoding="utf8"))
# token-level vitals (all pools) with last_trade_timestamp
tok = {}
mints = sorted({s["mint"] for s in sample})
for i in range(0, len(mints), 30):
    b = get(f"/onchain/networks/solana/tokens/multi/{','.join(mints[i:i+30])}?include_inactive_source=true&include=top_pools", f"tmulti_{i}.json")
    for t in b.get("data") or []:
        tok[t["attributes"]["address"]] = t
rows = []
for s in sample:
    m, p = s["mint"], s["pool"]
    info = ((load(f"info_{m}.json") or {}).get("data") or {}).get("attributes") or {}
    day = (((load(f"day_{p}.json") or {}).get("data") or {}).get("attributes") or {}).get("ohlcv_list") or []
    mins = (((load(f"min_{p}.json") or {}).get("data") or {}).get("attributes") or {}).get("ohlcv_list") or []
    tt = ((((load(f"tt_{m}.json") or {}).get("data") or {}).get("attributes") or {}).get("traders")) or []
    th = ((((load(f"th_{m}.json") or {}).get("data") or {}).get("attributes") or {}).get("holders")) or []
    hc = ((((load(f"hc_{m}.json") or {}).get("data") or {}).get("attributes") or {}).get("token_holders_list")) or []
    les = []
    le_status = "none"
    for f in sorted(glob.glob(os.path.join(RP, f"le_{p}_*.json"))):
        b = json.load(open(f, encoding="utf8"))
        if "_http_error" in b:
            le_status = "untracked"
            break
        le_status = "tracked"
        les += [e["attributes"] for e in b.get("data") or []]
    trades = (load(f"trades_{m}.json") or {}).get("data") or []
    ta = (tok.get(m) or {}).get("attributes") or {}
    tpools = [x["id"].split("_", 1)[1] for x in (((tok.get(m) or {}).get("relationships") or {}).get("top_pools") or {}).get("data") or []]
    ltt = fl(ta.get("last_trade_timestamp"))
    treserve = fl(ta.get("total_reserve_in_usd"))
    comp = None
    if not day:
        rows.append({"symbol": s["symbol"], "mint": m, "note": "no day ohlcv"})
        continue
    day = sorted(day)
    birth = day[0][0]
    peak_px = max(c[4] for c in day)  # robust: highest daily close, not a wick
    peak_px_day = max(day, key=lambda c: c[4])[0]
    peak_vol = max(c[5] for c in day)
    peak_vol_day = max(day, key=lambda c: c[5])[0]
    last_day = max(c[0] for c in day if c[5] > 0)
    life_vol = sum(c[5] for c in day)
    last_close = day[-1][4]
    drawdown = 1 - last_close / peak_px if peak_px else None
    # days from peak-volume day to 90% of lifetime volume reached after it (fade speed)
    after = [c for c in day if c[0] >= peak_vol_day]
    vol_after = sum(c[5] for c in after)
    # minute candles: largest 1-candle and 5-candle drops
    mins = sorted(mins)
    k1 = 0.0
    k5 = 0.0
    for i, c in enumerate(mins):
        if c[1]:
            k1 = max(k1, 1 - c[3] / max(c[1], c[2]))
        if i >= 5 and mins[i - 5][4]:
            hi = max(x[2] for x in mins[i - 5:i + 1])
            k5 = max(k5, 1 - c[4] / hi)
    # time from minute-level peak to -90%
    t90 = None
    if mins:
        pk = max(range(len(mins)), key=lambda i: mins[i][2])
        for j in range(pk, len(mins)):
            if mins[j][4] <= 0.1 * mins[pk][2]:
                t90 = (mins[j][0] - mins[pk][0]) / 60
                break
    dev = info.get("developer_address")
    dev_pct = fl(info.get("developer_holding_percentage"))
    adds = [e for e in les if e["kind"] == "add"]
    rems = [e for e in les if e["kind"] == "remove"]
    add_usd = sum(fl(e["volume_in_usd"]) or 0 for e in adds)
    rem_usd = sum(fl(e["volume_in_usd"]) or 0 for e in rems)
    first_adder = min(adds, key=lambda e: e["block_number"])["tx_from_address"] if adds else None
    rem_by_insider = sum(fl(e["volume_in_usd"]) or 0 for e in rems if e["tx_from_address"] in (dev, first_adder))
    if rems:
        pc = get(f"/onchain/networks/solana/pools/{p}?include_composition=true", f"comp_{p}.json")
        comp = (((pc.get("data") or {}).get("attributes") or {}).get("composition")) or (pc.get("data") or {}).get("attributes", {}).get("quote_token_balance")
        qnow = fl(((pc.get("data") or {}).get("attributes") or {}).get("quote_token_balance"))
        # removal share in the death window: quote removed within +-2 days of death vs what is left now
        wq = sum(fl(e["quote_token_amount"]) or 0 for e in rems if abs(time.mktime(time.strptime(e["block_timestamp"], "%Y-%m-%dT%H:%M:%SZ")) - time.timezone - last_day) <= 3 * 86400)
        rem_share = wq / (wq + qnow) if qnow is not None and (wq + qnow) > 0 else None
    else:
        rem_share = None
    big_rem = max(rems, key=lambda e: fl(e["volume_in_usd"]) or 0) if rems else None
    # profits
    pos = [t for t in tt if (fl(t["realized_pnl_usd"]) or 0) > 0]
    pnl_tot = sum(fl(t["realized_pnl_usd"]) for t in pos)
    early = [t for t in pos if peak_px and (fl(t["average_buy_price_usd"]) or 9e9) <= 0.10 * peak_px]
    early_share = sum(fl(t["realized_pnl_usd"]) for t in early) / pnl_tot if pnl_tot else None
    top5_share = sum(sorted((fl(t["realized_pnl_usd"]) for t in pos), reverse=True)[:5]) / pnl_tot if pnl_tot else None
    dev_trader = next((t for t in tt if t["address"] == dev), None)
    top = max(pos, key=lambda t: fl(t["realized_pnl_usd"])) if pos else None
    lp_pct = sum(fl(h["percentage"]) or 0 for h in th if (h.get("label") or "").upper() == "LP")
    holders_peak = max((c for _, c in hc), default=None)
    holders_now = hc[-1][1] if hc else None
    sells_window = [t["attributes"] for t in trades if t["attributes"]["kind"] == "sell"]
    sell_from = {}
    for t in sells_window:
        sell_from[t["tx_from_address"]] = sell_from.get(t["tx_from_address"], 0) + (fl(t["volume_in_usd"]) or 0)
    top_seller_share = (max(sell_from.values()) / sum(sell_from.values())) if sell_from else None
    early_sellers = {t["address"] for t in early}
    early_sell_share_window = (sum(v for a, v in sell_from.items() if a in early_sellers) / sum(sell_from.values())) if sell_from else None
    sdd = sol_drawdown(last_day // 86400)
    life_days = (last_day - birth) / 86400 + 1

    # ---- rules v0 ----
    scores = {}
    if le_status == "tracked" and rem_share is not None and rem_share >= 0.5:
        scores["L"] = 0.9 if rem_by_insider >= 0.5 * rem_usd else 0.6
    if (early_share or 0) >= 0.6 and drawdown and drawdown >= 0.9 and (t90 is not None and t90 <= 24 * 60):
        scores["S"] = 0.5 + 0.4 * (early_share - 0.6) / 0.4
    if k1 >= 0.6 or k5 >= 0.8:
        scores["K"] = 0.6 if k1 >= 0.6 else 0.5
    if life_days >= 7 and (t90 is None or t90 > 24 * 60) and "L" not in scores:
        scores["A"] = 0.6
    if sdd <= -0.15:
        scores["M"] = 0.4
    if not scores:
        cause = "U"
    else:
        cause = max(scores, key=scores.get)
        tot = sum(scores.values())
        if scores[cause] / tot < 0.5:
            cause = "U?" + cause
    rows.append(dict(symbol=s["symbol"], mint=m, pool=p, dex=s.get("dex") or s.get("launchpad"), le=le_status,
                     born=time.strftime("%Y-%m-%d", time.gmtime(birth)), died=time.strftime("%Y-%m-%d", time.gmtime(last_day)),
                     life_d=round(life_days), peak_vol=round(peak_vol), life_vol=round(life_vol), dd=round(drawdown or 0, 3),
                     k1=round(k1, 2), k5=round(k5, 2), t90_min=t90, add_usd=round(add_usd), rem_usd=round(rem_usd),
                     rem_insider=round(rem_by_insider), dev_pct=dev_pct, dev_in_traders=bool(dev_trader),
                     n_traders=len(tt), pnl_pos_tot=round(pnl_tot), top5=round(top5_share or 0, 2), early=round(early_share or 0, 2),
                     top_pnl=round(fl(top["realized_pnl_usd"])) if top else None, top_addr=top["address"][:6] if top else None,
                     lp_pct=round(lp_pct, 1), holders_peak=holders_peak, holders_now=holders_now,
                     window_sells=len(sells_window), top_seller=round(top_seller_share or 0, 2),
                     early_sell_win=round(early_sell_share_window or 0, 2), sol7d=round(sdd, 3),
                     mint_auth=info.get("mint_authority"), freeze=info.get("freeze_authority"),
                     rem_share=None if rem_share is None else round(rem_share, 2), tok_last_trade=time.strftime("%Y-%m-%d", time.gmtime(ltt)) if ltt else None,
                     tok_reserve=None if treserve is None else round(treserve), n_tok_pools=len(tpools), main_pool_is_top=(tpools[:1] == [p]),
                     launchpad=(info.get("launchpad_details") or {}).get("completed"), scores=scores, cause=cause))

json.dump(rows, open(os.path.join(HERE, "autopsy_v0.json"), "w"), indent=1)
cols = ["symbol", "dex", "le", "born", "died", "life_d", "peak_vol", "dd", "k1", "k5", "t90_min", "add_usd", "rem_usd", "rem_insider", "rem_share", "tok_last_trade", "tok_reserve", "n_tok_pools",
        "dev_pct", "dev_in_traders", "pnl_pos_tot", "top5", "early", "top_pnl", "holders_peak", "holders_now", "early_sell_win", "sol7d", "cause"]
print("\t".join(cols))
for r in rows:
    print("\t".join(str(r.get(c, ""))[:14] for c in cols))
print("calls", calls[0])
