#!/usr/bin/env python3
"""美股回调助手 data fetcher. Runs on CloudCone via cron; writes data.json next to index.html.
Sources (unofficial, may be delayed / may fail):
  - Yahoo Finance chart API (daily bars, 5y)
  - CNN Fear & Greed graphdata
Failure policy: per-symbol isolation; a failed symbol keeps its previous entry
flagged stale; if everything fails the old file is left untouched and exit!=0.
"""
import json, os, sys, time, urllib.request, urllib.parse
from datetime import datetime, timezone

OUT = os.environ.get("US_DIP_OUT", os.path.join(os.path.dirname(os.path.abspath(__file__)), "data.json"))
SYMBOLS = [
    # symbol, name, group
    ("VOO", "标普500 ETF (VOO)", "index"), ("SPY", "标普500 ETF (SPY)", "index"),
    ("QQQ", "纳指100 ETF (QQQ)", "index"), ("QQQM", "纳指100 ETF (QQQM)", "index"),
    ("DIA", "道指 ETF (DIA)", "index"), ("IWM", "罗素2000 ETF (IWM)", "index"),
    ("SPYM", "标普500 ETF (SPYM)", "index"),
    ("^VIX", "VIX 波动率", "vol"), ("^VXN", "VXN 纳指波动率", "vol"),
    ("^TNX", "10年期美债收益率", "macro"), ("DX-Y.NYB", "美元指数", "macro"),
    ("CL=F", "WTI 原油期货", "macro"), ("HYG", "高收益债 ETF (HYG)", "macro"),
    ("LQD", "投资级债 ETF (LQD)", "macro"), ("RSP", "标普等权 ETF (RSP)", "breadth"),
    ("^IRX", "13周国债收益率", "macro"),
]
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"

def get_json(url, headers=None, timeout=20):
    h = {"User-Agent": UA, "Accept": "application/json, text/plain, */*"}
    if headers: h.update(headers)
    req = urllib.request.Request(url, headers=h)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8", "replace"))

def fetch_symbol(sym):
    url = ("https://query1.finance.yahoo.com/v8/finance/chart/"
           + urllib.parse.quote(sym, safe="") + "?range=5y&interval=1d&includePrePost=false")
    d = get_json(url)
    res = d["chart"]["result"][0]
    meta, ts = res["meta"], res.get("timestamp") or []
    q = (res.get("indicators", {}).get("quote") or [{}])[0]
    closes, dates = [], []
    for t, c in zip(ts, q.get("close") or []):
        if c is None: continue
        dates.append(datetime.fromtimestamp(t, timezone.utc).strftime("%Y-%m-%d"))
        closes.append(round(float(c), 4))
    if len(closes) < 60:
        raise ValueError(f"too few bars: {len(closes)}")
    return {
        "symbol": sym, "currency": meta.get("currency", "USD"),
        "market_time": meta.get("regularMarketTime"),
        "exchange_tz": meta.get("exchangeTimezoneName"),
        "dates": dates, "closes": closes, "stale": False,
    }

def fetch_cnn():
    d = get_json("https://production.dataviz.cnn.io/index/fearandgreed/graphdata",
                 headers={"Referer": "https://www.cnn.com/markets/fear-and-greed",
                          "Origin": "https://www.cnn.com"})
    fg = d["fear_and_greed"]
    hist = (d.get("fear_and_greed_historical") or {}).get("data") or []
    pts = []
    for p in hist:
        try:
            pts.append([datetime.fromtimestamp(p["x"] / 1000, timezone.utc).strftime("%Y-%m-%d"),
                        round(float(p["y"]), 1)])
        except Exception:
            pass
    # downsample to ~weekly for old points, keep last 90 daily
    if len(pts) > 400:
        pts = pts[:-90:5] + pts[-90:]
    return {
        "score": round(float(fg["score"]), 1), "rating": fg.get("rating"),
        "timestamp": fg.get("timestamp"),
        "previous_close": fg.get("previous_close"),
        "previous_1_week": fg.get("previous_1_week"),
        "previous_1_month": fg.get("previous_1_month"),
        "previous_1_year": fg.get("previous_1_year"),
        "history": pts, "stale": False,
    }

def main():
    prev = {}
    if os.path.exists(OUT):
        try: prev = json.load(open(OUT))
        except Exception: prev = {}
    prev_syms = {s["symbol"]: s for s in prev.get("symbols", [])}
    out_syms, errors = [], {}
    for sym, name, group in SYMBOLS:
        try:
            e = fetch_symbol(sym); e["name"] = name; e["group"] = group
            out_syms.append(e)
        except Exception as ex:
            errors[sym] = f"{type(ex).__name__}: {ex}"[:200]
            if sym in prev_syms:
                old = dict(prev_syms[sym]); old["stale"] = True; out_syms.append(old)
        time.sleep(0.35)
    cnn, cnn_err = None, None
    try:
        cnn = fetch_cnn()
    except Exception as ex:
        cnn_err = f"{type(ex).__name__}: {ex}"[:200]
        if prev.get("cnn_fear_greed"):
            cnn = dict(prev["cnn_fear_greed"]); cnn["stale"] = True
    fresh = [s for s in out_syms if not s.get("stale")]
    if not fresh and not (cnn and not cnn.get("stale")):
        print("ALL SOURCES FAILED, keeping previous data.json", errors, cnn_err, file=sys.stderr)
        return 1
    payload = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "sources": [
            {"name": "Yahoo Finance chart API（非官方接口，日线，可能延迟）", "url": "https://finance.yahoo.com/"},
            {"name": "CNN Fear & Greed Index（非官方接口）", "url": "https://www.cnn.com/markets/fear-and-greed"},
        ],
        "symbols": out_syms, "cnn_fear_greed": cnn,
        "errors": errors, "cnn_error": cnn_err,
    }
    tmp = OUT + ".tmp"
    with open(tmp, "w") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, OUT)
    print(f"ok fresh={len(fresh)}/{len(SYMBOLS)} cnn={'ok' if cnn and not cnn.get('stale') else 'stale/none'} errors={list(errors)}")
    return 0

if __name__ == "__main__":
    sys.exit(main())
