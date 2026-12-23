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
    ("GC=F", "COMEX 黄金期货连续 (GC=F)", "quad"), ("ES=F", "CME 标普500 E-mini 期货连续 (ES=F)", "quad"),
    ("YM=F", "CBOT 道指 E-mini 期货连续 (YM=F)", "quad"), ("NQ=F", "CME 纳指100 E-mini 期货连续 (NQ=F)", "quad"),
    ("^GSPC", "标普500指数 (^GSPC)", "quad"),
    ("^VIX9D", "VIX9D 波动率指数", "vol"), ("^VIX3M", "VIX3M 波动率指数", "vol"),
    ("^VIX6M", "VIX6M 波动率指数", "vol"), ("^VIX1Y", "VIX1Y 波动率指数", "vol"), ("^FVX", "5年期美债收益率", "macro"),
    ("^TYX", "30年期美债收益率", "macro"),
]
OHLCV_SYMBOLS = {"GC=F", "ES=F", "YM=F", "NQ=F", "^GSPC", "CL=F"}  # last 756 bars
CL_MONTH_CODES = "FGHJKMNQUVXZ"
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
    ohlcv = []
    for i, t in enumerate(ts):
        c = (q.get("close") or [None] * len(ts))[i]
        if c is None: continue
        dstr = datetime.fromtimestamp(t, timezone.utc).strftime("%Y-%m-%d")
        dates.append(dstr)
        closes.append(round(float(c), 4))
        if sym in OHLCV_SYMBOLS:
            def _v(k):
                arr = q.get(k) or []
                v = arr[i] if i < len(arr) else None
                return round(float(v), 4) if v is not None else None
            ohlcv.append([dstr, _v("open"), _v("high"), _v("low"), round(float(c), 4),
                          int(q["volume"][i]) if q.get("volume") and q["volume"][i] else 0])
    if len(closes) < 60:
        raise ValueError(f"too few bars: {len(closes)}")
    return {
        "symbol": sym, "currency": meta.get("currency", "USD"),
        "market_time": meta.get("regularMarketTime"),
        "exchange_tz": meta.get("exchangeTimezoneName"),
        "dates": dates, "closes": closes, "stale": False,
        **({"ohlcv": ohlcv[-756:]} if ohlcv else {}),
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

def cl_strip_symbols(now=None):
    """Next 8 WTI contract months from current month, e.g. CLG27.NYM."""
    now = now or datetime.now(timezone.utc)
    y, m = now.year, now.month
    out = []
    for k in range(1, 9):
        mm = m + k; yy = y + (mm - 1) // 12; mm = (mm - 1) % 12 + 1
        out.append(f"CL{CL_MONTH_CODES[mm-1]}{yy % 100:02d}.NYM")
    return out

def fetch_treasury(prev):
    """US Treasury daily par yield curve (current month XML), accumulated into prev history."""
    import re as _re
    req = urllib.request.Request(
        "https://home.treasury.gov/sites/default/files/interest-rates/yield.xml",
        headers={"User-Agent": UA})
    xml = urllib.request.urlopen(req, timeout=25).read().decode("utf-8", "replace")
    hist = {row["date"]: row for row in (prev or {}).get("history", [])}
    for block in _re.findall(r"<G_NEW_DATE>(.*?)</G_NEW_DATE>", xml, _re.S):
        dm = _re.search(r"<BID_CURVE_DATE>([^<]+)</BID_CURVE_DATE>", block)
        if not dm: continue
        try:
            date = datetime.strptime(dm.group(1).strip(), "%d-%b-%y").strftime("%Y-%m-%d")
        except ValueError:
            continue
        row = {"date": date}
        for tag, key in [("BC_1MONTH","1M"),("BC_3MONTH","3M"),("BC_6MONTH","6M"),
                         ("BC_1YEAR","1Y"),("BC_2YEAR","2Y"),("BC_3YEAR","3Y"),
                         ("BC_5YEAR","5Y"),("BC_7YEAR","7Y"),("BC_10YEAR","10Y"),
                         ("BC_20YEAR","20Y"),("BC_30YEAR","30Y")]:
            vm = _re.search(rf"<{tag}>([^<]+)</{tag}>", block)
            if vm:
                try: row[key] = float(vm.group(1))
                except ValueError: pass
        if "2Y" in row and "10Y" in row:
            hist[date] = row
    fred_error = None
    # FRED DGS2/DGS10 (H.15 par yields) backfill for spread history; Treasury XML rows keep full curve
    try:
        req2 = urllib.request.Request(
            "https://fred.stlouisfed.org/graph/fredgraph.csv?id=DGS2,DGS10&cosd=2021-12-01",
            headers={"User-Agent": UA})
        import subprocess
        csv_text = subprocess.run(
            ["curl", "-s", "--max-time", "60", "-A", UA,
             "https://fred.stlouisfed.org/graph/fredgraph.csv?id=DGS2,DGS10&cosd=2021-12-01"],
            capture_output=True, text=True, timeout=70, check=True).stdout
        if "DGS2" not in csv_text[:100]:
            raise ValueError("unexpected FRED response")
        for line in csv_text.splitlines()[1:]:
            parts = line.split(",")
            if len(parts) != 3: continue
            date, v2, v10 = parts
            try:
                row = hist.setdefault(date, {"date": date})
                row.setdefault("2Y", float(v2)); row.setdefault("10Y", float(v10))
                row.setdefault("src", "FRED DGS2/DGS10")
            except ValueError:
                continue
    except Exception as ex:
        fred_error = f'{type(ex).__name__}: {ex}'[:160]
    rows = [hist[d] for d in sorted(hist)][-756:]
    if not rows:
        raise ValueError("no treasury rows parsed")
    return {"history": rows, "latest": rows[-1], "stale": False, "fred_error": fred_error,
            "source": "U.S. Treasury Daily Par Yield Curve (curve/latest) + FRED DGS2/DGS10 (spread history backfill)"}

def main():
    prev = {}
    if os.path.exists(OUT):
        try: prev = json.load(open(OUT))
        except Exception: prev = {}
    prev_syms = {s["symbol"]: s for s in prev.get("symbols", [])}
    out_syms, errors = [], {}
    all_symbols = SYMBOLS + [(s, f"NYMEX WTI 原油期货 {s}", "cl_strip") for s in cl_strip_symbols()]
    for sym, name, group in all_symbols:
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
    treasury, treasury_err = None, None
    try:
        treasury = fetch_treasury(prev.get("treasury_yield"))
    except Exception as ex:
        treasury_err = f"{type(ex).__name__}: {ex}"[:200]
        if prev.get("treasury_yield"):
            treasury = dict(prev["treasury_yield"]); treasury["stale"] = True
    # CL fixed pair: first two strip contracts still trading on the latest strip date
    strip = [e for e in out_syms if e.get("group") == "cl_strip" and e.get("dates")]
    cl_pair = None
    if strip:
        latest = max(e["dates"][-1] for e in strip)
        active = [e for e in strip if e["dates"][-1] == latest]
        if len(active) >= 2:
            cl_pair = {"near": active[0]["symbol"], "far": active[1]["symbol"],
                       "as_of": latest,
                       "rule": "固定两腿：采集时仍在交易的最近两个具体月份合约；非连续 CL1!-CL2! 滚动价差，换月后腿会变更"}
    payload = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "sources": [
            {"name": "Yahoo Finance chart API（非官方接口，日线，可能延迟）", "url": "https://finance.yahoo.com/"},
            {"name": "CNN Fear & Greed Index（非官方接口）", "url": "https://www.cnn.com/markets/fear-and-greed"},
            {"name": "U.S. Treasury Daily Par Yield Curve Rates（财政部官方，每日更新有滞后）", "url": "https://home.treasury.gov/resource-center/data-chart-center/interest-rates"},
        ],
        "symbols": out_syms, "cnn_fear_greed": cnn,
        "treasury_yield": treasury, "treasury_error": treasury_err, "cl_pair": cl_pair,
        "errors": errors, "cnn_error": cnn_err,
    }
    tmp = OUT + ".tmp"
    with open(tmp, "w") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, OUT)
    print(f"ok fresh={len(fresh)}/{len(all_symbols)} cnn={'ok' if cnn and not cnn.get('stale') else 'stale/none'} errors={list(errors)}")
    return 0

if __name__ == "__main__":
    sys.exit(main())
