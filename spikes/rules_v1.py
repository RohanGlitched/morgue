"""Morgue draft rules v1 on the spike sample (cached responses only, no new calls).
Writes spikes/autopsy_v1.json and prints a table. Derived features only.
Lessons from v0 baked in: close-based (not wick-based) collapse; death time from a volume threshold,
not the last trade (dust bots touch dead pools); token-level vitals decide death, not one pool.
"""
import json, os, time, glob

HERE = os.path.dirname(os.path.abspath(__file__))
RP = os.path.join(HERE, "raw_pro")


def L(n):
    fp = os.path.join(RP, n)
    return json.load(open(fp, encoding="utf8")) if os.path.exists(fp) else {}


def fl(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


def ts(s):
    return int(time.mktime(time.strptime(s, "%Y-%m-%dT%H:%M:%SZ")) - time.timezone)


tok = {}
for f in glob.glob(os.path.join(RP, "tmulti_*.json")):
    for t in json.load(open(f, encoding="utf8")).get("data") or []:
        tok[t["attributes"]["address"]] = t["attributes"]
sol = {int(t // 1000 // 86400): p for t, p in L("sol_240d.json").get("prices", [])}
NOW = ts("2026-12-02T09:00:00Z")
sample = json.load(open(os.path.join(HERE, "raw", "_sample_all.json"), encoding="utf8"))
seen, out = set(), []
for s in sample:
    m, p = s["mint"], s["pool"]
    if (m, p) in seen:
        continue
    seen.add((m, p))
    ta = tok.get(m, {})
    day = sorted((((L(f"day_{p}.json").get("data") or {}).get("attributes") or {}).get("ohlcv_list")) or [])
    if not day:
        continue
    mins = sorted((((L(f"min_{p}.json").get("data") or {}).get("attributes") or {}).get("ohlcv_list")) or [])
    info = (L(f"info_{m}.json").get("data") or {}).get("attributes") or {}
    tt = ((L(f"tt_{m}.json").get("data") or {}).get("attributes") or {}).get("traders") or []
    les, tracked = [], None
    for f in sorted(glob.glob(os.path.join(RP, f"le_{p}_*.json"))):
        b = json.load(open(f, encoding="utf8"))
        tracked = "_http_error" not in b
        les += [e["attributes"] for e in (b.get("data") or [])]
    comp = (L(f"comp_{p}.json").get("data") or {}).get("attributes") or {}
    dev = info.get("developer_address")

    # --- vitals (token level) ---
    tres = fl(ta.get("total_reserve_in_usd"))
    peak_vol = max(c[5] for c in day)
    thr = max(100.0, 0.005 * peak_vol)
    alive_days = [c for c in day if c[5] >= thr]
    last_breath = max(c[0] for c in alive_days) if alive_days else day[0][0]
    recent_vol = sum(c[5] for c in day if c[0] >= NOW - 14 * 86400)
    dead = (tres is not None and tres < 1000 and recent_vol < 1000) or (NOW - last_breath > 14 * 86400 and (tres or 0) < 5000)
    # --- collapse (close based, minute data around peak volume day) ---
    peak_close = max(c[4] for c in day)
    collapse_t, t90 = None, None
    if mins:
        pk = max(range(len(mins)), key=lambda i: mins[i][4])
        for j in range(pk, len(mins)):
            if mins[j][4] <= 0.1 * mins[pk][4] and all(c[4] <= 0.3 * mins[pk][4] for c in mins[j:]):
                collapse_t, t90 = mins[j][0], (mins[j][0] - mins[pk][0]) / 60
                break
    mechanism = ("sudden" if t90 is not None and t90 <= 10 else "rapid" if t90 is not None and t90 <= 1440 else "slow")
    # --- liquidity removal ---
    rems = [e for e in les if e["kind"] == "remove"]
    adds = [e for e in les if e["kind"] == "add"]
    first_adder = min(adds, key=lambda e: e["block_number"])["tx_from_address"] if adds else None
    qnow = fl(comp.get("quote_token_balance"))
    big = None
    if rems:
        big = max(rems, key=lambda e: fl(e["volume_in_usd"]) or 0)
        q_big = fl(big["quote_token_amount"]) or 0
        # share of the quote side taken by the removals in the 48 h ending at the largest one
        win = [e for e in rems if 0 <= ts(big["block_timestamp"]) - ts(e["block_timestamp"]) <= 172800]
        q_win = sum(fl(e["quote_token_amount"]) or 0 for e in win)
        after_trades = [c for c in day if c[0] > ts(big["block_timestamp"]) and c[5] >= thr]
        rem_share = q_win / (q_win + qnow) if (qnow is not None and not after_trades and q_win + (qnow or 0) > 0) else None
        remover = big["tx_from_address"]
        rem_role = "deployer" if remover == dev else ("pool's first liquidity provider" if remover == first_adder else "other wallet")
        if mechanism == "slow" and not after_trades:
            mechanism = "drained"
    else:
        rem_share, remover, rem_role = None, None, None
    # --- profits ---
    pos = [t for t in tt if (fl(t["realized_pnl_usd"]) or 0) > 0]
    P = sum(fl(t["realized_pnl_usd"]) for t in pos) or 0
    zb = [t for t in pos if (t.get("total_buy_count") or 0) == 0]
    early = [t for t in pos if t not in zb and (fl(t["average_buy_price_usd"]) or 9e9) <= 0.1 * peak_close]
    dvt = [t for t in pos if t["address"] == dev]
    share = lambda xs: (sum(fl(t["realized_pnl_usd"]) for t in xs) / P) if P else 0
    zb_s, early_s, dev_s = share(zb), share(early), share(dvt)
    top = max(pos, key=lambda t: fl(t["realized_pnl_usd"])) if pos else None
    # --- SOL context ---
    dd = 0.0
    d0 = last_breath // 86400
    for d in range(d0 - 3, d0 + 1):
        a, b = sol.get(d - 7), sol.get(d)
        if a and b:
            dd = min(dd, b / a - 1)

    # --- rules v1 (underlying cause) ---
    ev = {}
    if tracked and rems and rem_share is not None and rem_share >= 0.5:
        ev["L"] = 0.95 if rem_role in ("deployer", "pool's first liquidity provider") else 0.7
    if zb_s >= 0.5 and mechanism in ("sudden", "rapid"):
        ev["P"] = 0.6 + 0.35 * min(1, (zb_s - 0.5) / 0.4)
    if dev_s >= 0.25:
        ev["D"] = 0.5 + 0.4 * min(1, (dev_s - 0.25) / 0.5)
    if early_s >= 0.6 and mechanism in ("sudden", "rapid"):
        ev["E"] = 0.55
    if mechanism == "slow" and not ev:
        ev["A"] = 0.6 if (zb_s + early_s + dev_s) < 0.5 else 0.4
    if dd <= -0.15 and mechanism == "slow":
        ev["M"] = 0.45
    if ev:
        tot = sum(ev.values())
        probs = {k: round(v / tot, 2) for k, v in ev.items()}
        best = max(probs, key=probs.get)
        verdict = best if probs[best] >= 0.6 else "U"
    else:
        probs, verdict = {}, "U"
    out.append(dict(symbol=s["symbol"], mint=m, pool=p, dex=s.get("dex") or "pumpswap (pump.fun grad)", dead=dead,
                    tok_reserve=tres, last_breath=time.strftime("%Y-%m-%d", time.gmtime(last_breath)),
                    collapse=time.strftime("%Y-%m-%d %H:%M", time.gmtime(collapse_t)) if collapse_t else None,
                    t90_min=t90, mechanism=mechanism, le_tracked=tracked, n_remove=len(rems), rem_share=None if rem_share is None else round(rem_share, 2),
                    rem_role=rem_role, rem_usd=round(sum(fl(e["volume_in_usd"]) or 0 for e in rems)), pnl_pos=round(P),
                    zero_buy_share=round(zb_s, 2), n_zero_buy=len(zb), early_share=round(early_s, 2), dev_share=round(dev_s, 2),
                    top_wallet=(top["address"][:4] + "…" + top["address"][-4:]) if top else None, top_pnl=round(fl(top["realized_pnl_usd"])) if top else None,
                    holders_now=(info.get("holders") or {}).get("count"), dev_pct_now=fl(info.get("developer_holding_percentage")),
                    sol7d=round(dd, 3), probs=probs, verdict=verdict))

json.dump(out, open(os.path.join(HERE, "autopsy_v1.json"), "w"), indent=1)
cols = ["symbol", "dex", "dead", "tok_reserve", "last_breath", "collapse", "t90_min", "mechanism", "n_remove", "rem_share", "rem_role", "rem_usd",
        "pnl_pos", "n_zero_buy", "zero_buy_share", "early_share", "dev_share", "top_wallet", "top_pnl", "holders_now", "sol7d", "probs", "verdict"]
print("\t".join(cols))
for r in out:
    print("\t".join(str(r.get(c))[:22] for c in cols))
