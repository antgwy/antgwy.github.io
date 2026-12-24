#!/usr/bin/env python3
"""Top 500 美股选股器 data collector. Runs on CloudCone via cron.

Universe: Nasdaq market-cap screener first, Stock Analysis mega+large cap
fallback (measured on CloudCone 2026-12-25: Nasdaq API/page 403,
Stock Analysis 200). Daily bars: Yahoo Finance chart API, adjusted
(div+split), ~2 years, incremental per-symbol cache under cache/.
Writes data.json (summary) + detail/<SYMBOL>.json next to this file;
both are git-ignored so `git pull` never conflicts. A failed run keeps
the previous snapshot untouched.

GG formula (black-box calibrated against the original site, 2026-12-25,
probe1 60 synthetic series: day/week MAE 0.0027 = rounding error):
  RSV = (C - LLV55(L)) / (HHV55(H) - LLV55(L)) * 100, first RSV at bar 55
  K seed = first RSV, K += 0.2*(RSV-K)
  D seed = first K,   D += (1/3)*(K-D)
  J = 3K - 2D
  GG seed = first J,  GG += 0.5*(J-GG), unclamped
Weekly bars: natural (Mon-Sun) week aggregation, same formula,
<56 weeks -> no weekly GG. MA271 = mean of last 271 adjusted closes.
Blue bottom: day GG < 10 and close > MA271 (unrounded comparison).

Cron (America/New_York, CRON_TZ): 16:20 post-close, 17:50 retry (+90m),
08:30 next day pre-open fill. Request spacing >= 1.5s.
"""
import json, os, re, sys, time, urllib.request, urllib.parse
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

BASE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(BASE, "cache")
OUT = os.path.join(BASE, "data.json")
DETAIL = os.path.join(BASE, "detail")
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
SPACING = 1.5
ET = ZoneInfo("America/New_York")

# NYSE holidays / early closes (13:00 ET). 2026-2028, best effort.
HOLIDAYS = {
    "2026-01-01","2026-01-19","2026-02-16","2026-04-03","2026-05-25",
    "2026-06-19","2026-07-03","2026-09-07","2026-11-26","2026-12-25",
    "2027-01-01","2027-01-18","2027-02-15","2027-03-26","2027-05-31",
    "2027-06-18","2027-07-05","2027-09-06","2027-11-25","2027-12-24",
    "2028-01-17","2028-02-21","2028-04-14","2028-05-29","2028-06-19",
    "2028-07-04","2028-09-04","2028-11-23","2028-12-25",
}
EARLY_CLOSE = {
    "2026-07-02","2026-11-27","2026-12-24",
    "2027-07-02","2027-11-26",
    "2028-07-03","2028-11-24",
}

_last_req = [0.0]
def fetch(url, headers=None, timeout=25):
    wait = SPACING - (time.time() - _last_req[0])
    if wait > 0:
        time.sleep(wait)
    h = {"User-Agent": UA, "Accept": "application/json, text/html, */*"}
    if headers:
        h.update(headers)
    req = urllib.request.Request(url, headers=h)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.read().decode("utf-8", "replace")
    finally:
        _last_req[0] = time.time()

# ---------------- calendar ----------------
def is_session(d):
    return d.weekday() < 5 and d.isoformat() not in HOLIDAYS

def last_completed_session(now_et=None):
    now = now_et or datetime.now(ET)
    d = now.date()
    close_h = 13 if d.isoformat() in EARLY_CLOSE else 16
    if is_session(d) and (now.hour, now.minute) >= (close_h, 5):
        return d
    d -= timedelta(days=1)
    while not is_session(d):
        d -= timedelta(days=1)
    return d

# ---------------- universe ----------------
def parse_cap(s):
    m = re.match(r"([\d.]+)\s*([TBMK])", s.strip().upper())
    if not m:
        return None
    return float(m.group(1)) * {"T": 1e12, "B": 1e9, "M": 1e6, "K": 1e3}[m.group(2)]

def universe_nasdaq():
    url = ("https://api.nasdaq.com/api/screener/stocks?tableonly=true"
           "&limit=10000&offset=0&download=true")
    d = json.loads(fetch(url, {"Referer": "https://www.nasdaq.com/market-activity/stocks/screener",
                                "Accept-Language": "en-US,en;q=0.9"}))
    rows = d["data"]["table"]["rows"]
    out = []
    for r in rows:
        cap = parse_cap(str(r.get("marketCap") or ""))
        sym = (r.get("symbol") or "").strip().upper()
        if sym and cap:
            out.append({"symbol": sym, "name": (r.get("name") or "").strip(), "cap": cap})
    out.sort(key=lambda x: -x["cap"])
    if len(out) < 500:
        raise ValueError(f"nasdaq universe too small: {len(out)}")
    return out[:500], "Nasdaq 市值榜"

def universe_stockanalysis():
    out, seen = [], set()
    for slug in ("mega-cap-stocks", "large-cap-stocks"):
        html = fetch(f"https://stockanalysis.com/list/{slug}/")
        for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", html, re.S)[1:]:
            cells = [re.sub(r"<[^>]+>", "", c).strip()
                     for c in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", tr, re.S)]
            if len(cells) < 4:
                continue
            sym, name, cap = cells[1].upper(), cells[2], parse_cap(cells[3])
            if sym and cap and sym not in seen:
                seen.add(sym)
                out.append({"symbol": sym, "name": name, "cap": cap})
    out.sort(key=lambda x: (-x["cap"], x["symbol"]))
    if len(out) < 500:
        raise ValueError(f"stockanalysis universe too small: {len(out)}")
    return out[:500], "Stock Analysis 市值榜"

def load_universe():
    """Refresh at most weekly; Nasdaq first, Stock Analysis fallback,
    last-good cache if both fail."""
    path = os.path.join(CACHE, "universe.json")
    cached = None
    if os.path.exists(path):
        try:
            cached = json.load(open(path))
        except Exception:
            cached = None
    if cached and (date.today() - date.fromisoformat(cached["asOf"])).days < 6 \
            and len(cached.get("rows", [])) >= 500:
        return cached["rows"], cached["source"], cached["asOf"]
    errors = []
    for fn in (universe_nasdaq, universe_stockanalysis):
        try:
            rows, source = fn()
            os.makedirs(CACHE, exist_ok=True)
            with open(path, "w") as f:
                json.dump({"asOf": date.today().isoformat(), "source": source,
                           "rows": rows}, f, ensure_ascii=False)
            return rows, source, date.today().isoformat()
        except Exception as e:
            errors.append(f"{fn.__name__}: {type(e).__name__} {e}")
    if cached and cached.get("rows"):
        print("universe refresh failed, using cache:", "; ".join(errors), file=sys.stderr)
        return cached["rows"], cached["source"] + "（缓存）", cached["asOf"]
    raise RuntimeError("universe unavailable: " + "; ".join(errors))

# ---------------- bars ----------------
def yahoo_symbol(sym):
    return sym.replace(".", "-").replace("/", "-")

def fetch_bars(sym, rng):
    url = ("https://query1.finance.yahoo.com/v8/finance/chart/"
           + urllib.parse.quote(yahoo_symbol(sym), safe="")
           + f"?range={rng}&interval=1d&includePrePost=false&events=div,split")
    d = json.loads(fetch(url))
    res = d["chart"]["result"][0]
    ts = res.get("timestamp") or []
    ind = res.get("indicators", {})
    q = (ind.get("quote") or [{}])[0]
    adj = (ind.get("adjclose") or [{}])[0].get("adjclose") or [None] * len(ts)
    bars = []
    for i, t in enumerate(ts):
        c = (q.get("close") or [None] * len(ts))[i]
        if c is None:
            continue
        def v(k):
            a = q.get(k) or []
            return float(a[i]) if i < len(a) and a[i] is not None else float(c)
        dstr = datetime.fromtimestamp(t, ET).strftime("%Y-%m-%d")
        a = adj[i] if i < len(adj) and adj[i] else float(c)
        vol = (q.get("volume") or [0] * len(ts))[i] or 0
        bars.append([dstr, v("open"), v("high"), v("low"), float(c), float(a), int(vol)])
    if not bars:
        raise ValueError("no bars")
    return bars

def load_bars(sym, target):
    """Incremental: 1mo refresh merged into cache; full 2y on cold cache
    or when the adjustment factor of overlapping bars changed."""
    path = os.path.join(CACHE, "bars", yahoo_symbol(sym) + ".json")
    cached = {}
    if os.path.exists(path):
        try:
            cached = {b[0]: b for b in json.load(open(path))["bars"]}
        except Exception:
            cached = {}
    if cached and max(cached) >= target.isoformat():
        # already have the target session; still refresh weekly for corrections
        fetched = None
        age_days = (date.today() - date.fromisoformat(max(cached))).days
        if age_days < 4:
            return sorted(cached.values()), "cache"
    rng = "1mo" if cached else "2y"
    fresh = fetch_bars(sym, rng)
    if cached:
        changed = any(
            b[0] in cached and cached[b[0]][4] and b[4] and
            abs((b[5] / b[4]) / (cached[b[0]][5] / cached[b[0]][4]) - 1) > 1e-6
            for b in fresh)
        if changed:
            fresh = fetch_bars(sym, "2y")
            cached = {}
    for b in fresh:
        cached[b[0]] = b
    bars = sorted(cached.values())
    cutoff = (target - timedelta(days=800)).isoformat()
    bars = [b for b in bars if b[0] >= cutoff]
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w") as f:
        json.dump({"bars": bars}, f)
    os.replace(tmp, path)
    return bars, "fetch"

# ---------------- indicators ----------------
def gg_series(bars):
    """bars: list of (high, low, close). Returns list of GG or None."""
    n = len(bars)
    out = [None] * n
    if n < 55:
        return out
    k = d = g = None
    for i in range(54, n):
        seg = bars[i - 54:i + 1]
        hh = max(b[0] for b in seg)
        ll = min(b[1] for b in seg)
        rsv = 50.0 if hh == ll else (bars[i][2] - ll) / (hh - ll) * 100.0
        if k is None:
            k = rsv; d = k; g = 3 * k - 2 * d
        else:
            k += 0.2 * (rsv - k)
            d += (1.0 / 3.0) * (k - d)
            g += 0.5 * ((3 * k - 2 * d) - g)
        out[i] = g
    return out

def ma_series(closes, n=271):
    out = [None] * len(closes)
    s = 0.0
    for i, c in enumerate(closes):
        s += c
        if i >= n:
            s -= closes[i - n]
        if i >= n - 1:
            out[i] = s / n
    return out

def weekly_bars(bars):
    """bars: adjusted [date,o,h,l,c,adj,v]. Natural-week aggregation."""
    weeks = {}
    for b in bars:
        d = date.fromisoformat(b[0])
        key = d - timedelta(days=d.weekday())
        if key not in weeks:
            weeks[key] = [b[0], b[1], b[2], b[3], b[4], b[5]]
        else:
            w = weeks[key]
            w[0] = b[0]; w[2] = max(w[2], b[2]); w[3] = min(w[3], b[3])
            w[4] = b[4]; w[5] += b[5]
    return [weeks[k] for k in sorted(weeks)]

def filter_flags(gg, prev_gg, blue, prev_blue, wgg, ma, ma_prev20, close):
    """Four extra filters (GPT Plus 2026-12-25 enriched definitions).
    Tri-state: None = unknown (insufficient history), never a hit.
    低位回升 pure GG (today may exceed 10); 向上退蓝 excludes break-down
    exits; 强势回调 includes blue; 长期均线附近 dev <= 10% inclusive,
    compared as close <= MA271*1.1 to avoid float boundary error."""
    return {
        "fLowRise": None if gg is None or prev_gg is None
                    else prev_gg < 10 and gg > prev_gg,
        "fExitUp": None if prev_blue is None or gg is None or ma is None
                   else bool(prev_blue) and gg >= 10 and close > ma,
        "fStrong": None if blue is None or wgg is None or ma is None
                   or ma_prev20 is None
                   else bool(blue) and wgg > 50 and ma > ma_prev20,
        "fNearMa": None if blue is None or ma is None
                   else bool(blue) and close <= ma * 1.1,
    }

def analyze(sym, name, rank, cap, raw_bars, target):
    """Returns (row, detail) computed on adjusted bars up to target."""
    bars = [b for b in raw_bars if b[0] <= target.isoformat()]
    # ~2 calendar years window, matching the original site's seeding
    try:
        start = target.replace(year=target.year - 2)
    except ValueError:  # Feb 29
        start = target.replace(year=target.year - 2, day=28)
    bars = [b for b in bars if b[0] >= start.isoformat()]
    row = {"s": sym, "name": name, "rank": rank, "cap": cap,
           "date": bars[-1][0] if bars else None, "bars": len(bars),
           "close": None, "chg": None, "gg": None, "wgg": None,
           "status": "不足", "ma": None, "dev": None, "streak": None,
           "streakLB": False, "recent10": [], "r3": False, "r5": False,
           "r10": False, "prevGG": None, "ggDelta": None, "signal": "不足",
           "fLowRise": None, "fExitUp": None, "fStrong": None,
           "fNearMa": None}
    if bars:
        row["close"] = round(bars[-1][4], 4)
        if len(bars) >= 2 and bars[-2][5]:
            row["chg"] = bars[-1][5] / bars[-2][5] - 1
    if len(bars) < 56:
        row["reason"] = "日线不足"
        detail = {"s": sym, "date": row["date"], "bars": [
            [b[0], round(b[1], 4), round(b[2], 4), round(b[3], 4),
             round(b[4], 4), b[6], None, None, None] for b in bars[-60:]]} if bars else None
        return row, detail
    # anchor adjusted OHLC to the last raw close scale
    last = bars[-1]
    anchor = (last[5] / last[4]) if last[4] else 1.0
    adj = []
    for b in bars:
        f = ((b[5] / b[4]) / anchor) if b[4] else 1.0
        adj.append([b[0], b[1] * f, b[2] * f, b[3] * f, b[4] * f, b[6]])
    closes = [b[4] for b in adj]
    gg = gg_series([(b[2], b[3], b[4]) for b in adj])
    ma = ma_series(closes)
    blue = [None] * len(adj)
    for i in range(len(adj)):
        if gg[i] is not None and ma[i] is not None:
            blue[i] = gg[i] < 10 and closes[i] > ma[i]
    wk = weekly_bars(adj)
    wgg = gg_series([(w[2], w[3], w[4]) for w in wk]) if len(wk) >= 56 else [None] * len(wk)

    i = len(adj) - 1
    row["close"] = round(last[4], 4)
    if len(bars) >= 2 and bars[-2][5]:
        row["chg"] = bars[-1][5] / bars[-2][5] - 1
    row["gg"] = gg[i]
    row["prevGG"] = gg[i - 1] if i >= 1 else None
    if gg[i] is not None and gg[i - 1] is not None:
        row["ggDelta"] = gg[i] - gg[i - 1]
    row["wgg"] = wgg[-1] if wgg else None
    row["ma"] = ma[i]
    if ma[i]:
        row["dev"] = closes[i] / ma[i] - 1
    # status machine: unknown never counts as not-blue
    if blue[i] is None:
        row["status"] = "不足"
    elif not blue[i]:
        row["status"] = "未蓝"
        row["streak"] = 0
    else:
        prev = blue[i - 1] if i >= 1 else None
        row["status"] = "新变蓝" if prev is False else ("持续蓝" if prev else "持续蓝")
        if prev is None:
            row["status"] = "持续蓝"  # blue, prior unknown: not claimed fresh
        streak = 0
        j = i
        while j >= 0 and blue[j]:
            streak += 1
            j -= 1
        row["streak"] = streak
        row["streakLB"] = j < 0 or blue[j] is None
    # fresh-blue events in last 3/5/10 sessions incl. today, exits still count
    fresh_idx = [j for j in range(1, len(adj))
                 if blue[j] and blue[j - 1] is False]
    for n, key in ((3, "r3"), (5, "r5"), (10, "r10")):
        row[key] = any(j > i - n for j in fresh_idx)
    row["recent10"] = [adj[j][0] for j in fresh_idx if j > i - 10][::-1]
    row.update(filter_flags(
        gg[i], row["prevGG"], blue[i], blue[i - 1] if i >= 1 else None,
        row["wgg"], ma[i], ma[i - 20] if i >= 20 else None, closes[i]))
    # JJMM signal label: blue + GG rising vs yesterday = 初反 (inferred
    # from original-site samples NVDA=蓝底 falling, AMD=初反 rising;
    # not part of the calibrated formula)
    if blue[i] is None:
        row["signal"] = "不足"
    elif not blue[i]:
        row["signal"] = "未蓝"
    elif row["ggDelta"] is not None and row["ggDelta"] > 0:
        row["signal"] = "初反"
    else:
        row["signal"] = "蓝底"
    detail = {"s": sym, "date": row["date"],
              "bars": [[adj[j][0], round(adj[j][1], 4), round(adj[j][2], 4),
                        round(adj[j][3], 4), round(adj[j][4], 4), adj[j][5],
                        None if gg[j] is None else round(gg[j], 4),
                        None if ma[j] is None else round(ma[j], 4),
                        blue[j]] for j in range(max(0, i - 59), i + 1)]}
    return row, detail

# ---------------- main ----------------
def main():
    t0 = time.time()
    target = last_completed_session()
    universe, source, uni_asof = load_universe()
    rows, details = [], {}
    extra_rows = []
    reasons = {}
    fetched = cached_n = 0
    for rank, u in enumerate(universe, 1):
        sym = u["symbol"]
        try:
            bars, how = load_bars(sym, target)
            if how == "fetch":
                fetched += 1
            else:
                cached_n += 1
        except Exception as e:
            reasons["行情源暂时不可用"] = reasons.get("行情源暂时不可用", 0) + 1
            print(f"{sym} fetch failed: {type(e).__name__} {e}", file=sys.stderr)
            # fall back to stale cache if present
            path = os.path.join(CACHE, "bars", yahoo_symbol(sym) + ".json")
            if os.path.exists(path):
                try:
                    bars = json.load(open(path))["bars"]
                except Exception:
                    bars = []
            else:
                bars = []
        row, detail = analyze(sym, u["name"], rank, u["cap"], bars, target)
        if row.get("reason"):
            reasons[row["reason"]] = reasons.get(row["reason"], 0) + 1
        rows.append(row)
        if detail:
            details[sym] = detail
    have = {r["s"] for r in rows}
    for sym in ("NVDA", "AMAT", "GOOG", "LRCX", "AMD", "TSLA", "AVGO"):
        if sym in have:
            continue
        try:
            bars, _how = load_bars(sym, target)
        except Exception as e:
            print(f"extra {sym} failed: {e}", file=sys.stderr)
            continue
        row, detail = analyze(sym, sym, None, None, bars, target)
        extra_rows.append(row)
        if detail:
            details[sym] = detail
    valid = sum(1 for r in rows if r["date"] == target.isoformat())
    day_gg = sum(1 for r in rows if r["gg"] is not None and r["date"] == target.isoformat())
    week_gg = sum(1 for r in rows if r["wgg"] is not None and r["date"] == target.isoformat())
    counts = {"listed": len(rows), "valid": valid, "dayGG": day_gg,
              "weekGG": week_gg, "skipped": len(rows) - valid,
              "reasons": reasons}
    print(f"target={target} listed={len(rows)} valid={valid} dayGG={day_gg} "
          f"weekGG={week_gg} fetched={fetched} cache={cached_n} "
          f"elapsed={time.time()-t0:.0f}s reasons={reasons}")
    # publish guard: never replace a good snapshot with a broken one
    if os.path.exists(OUT):
        try:
            prev = json.load(open(OUT))
            if valid < 450 and prev.get("targetSession", "") >= target.isoformat() \
                    and prev.get("counts", {}).get("valid", 0) > valid:
                print("publish aborted: keeping previous snapshot", file=sys.stderr)
                return 2
        except Exception:
            pass
    if valid == 0:
        print("no valid rows; keeping previous snapshot", file=sys.stderr)
        return 2
    os.makedirs(DETAIL, exist_ok=True)
    for sym, detail in details.items():
        tmp = os.path.join(DETAIL, yahoo_symbol(sym) + ".json.tmp")
        with open(tmp, "w") as f:
            json.dump(detail, f, ensure_ascii=False, separators=(",", ":"))
        os.replace(tmp, os.path.join(DETAIL, yahoo_symbol(sym) + ".json"))
    payload = {
        "schema": 1,
        "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "targetSession": target.isoformat(),
        "universeSource": source, "universeAsOf": uni_asof,
        "barsSource": "Yahoo Finance 复权日线",
        "counts": counts, "rows": rows, "extraRows": extra_rows,
    }
    tmp = OUT + ".tmp"
    with open(tmp, "w") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, OUT)
    print(f"published {OUT} ({os.path.getsize(OUT)}B) details={len(details)}")
    return 0

if __name__ == "__main__":
    sys.exit(main())
