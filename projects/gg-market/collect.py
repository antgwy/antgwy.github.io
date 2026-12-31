#!/usr/bin/env python3
"""Top 1500 美股选股器 data collector (V15 合并版数据层). Runs on CloudCone via cron.

Universe: market-cap mother pool of 1500 (Nasdaq screener first, Stock
Analysis mega/large/mid/small-cap lists with ?page=N pagination as
fallback; measured on CloudCone 2026-12-25: Nasdaq API/page 403,
Stock Analysis 200). Frontend slices the mother pool by `rank` into
500/1000/1500. Daily bars: Yahoo Finance chart API, adjusted
(div+split), ~6.4 years cached per symbol under cache/ (long history
only serves weekly MA271), incremental merge. Writes data.json
(summary) + detail/<SYMBOL>.json next to this file; both git-ignored.
A failed run keeps the previous snapshot untouched. Field schema:
SCHEMA_V15.md in the replica workspace (frontend/JS import path must
implement the same definitions).

GG formula (black-box calibrated against the original site, 2026-12-25,
probe1 60 synthetic series: day/week MAE 0.0027 = rounding error).
V15 popup claims 34d/21w unsmoothed; unverified (auth gate), NOT adopted:
  RSV = (C - LLV55(L)) / (HHV55(H) - LLV55(L)) * 100, first RSV at bar 55
  K seed = first RSV, K += 0.2*(RSV-K)
  D seed = first K,   D += (1/3)*(K-D)
  J = 3K - 2D
  GG seed = first J,  GG += 0.5*(J-GG), unclamped
GG/MA271/daily signals are computed on the trailing ~2y slice exactly
as before (calibration seeding); the ~6.4y history only feeds weekly
MA271. Weekly bars: natural (Mon-Sun) week aggregation, same GG
formula on the 2y slice, <56 weeks -> no weekly GG. MA271 = mean of
last 271 adjusted closes; weekly MA271 = mean of last 271 weekly
closes, <271 weeks -> unknown (None), never a shorter proxy.

Signals (tri-state: True/False/None=unknown, unknown never a hit;
comparisons on unrounded values):
  blue          day GG<10 and close>MA271 (state; legacy unknown
                semantics: None if GG or MA271 unknown)
  newBlue       blue today, not blue yesterday
  bottomEvent   GG<10 for >=2 straight days, first day back >=10
                with close>MA271 (event, trigger day only)
  turnUp        低位拐头向上 = 初反 (merged): prev GG<10, today
                GG>=10, close>MA271
  confirm       within 1-3 sessions after a turnUp day, close breaks
                above that day's high; marked on the break day, each
                turnUp confirms at most once
  turnDownHigh  prev GG>90 and today GG<=90 (equal 90 counts as
                broken; deliberate, differs from strict <90)
  volBreak      volume >=1.5x mean of prior 20 sessions (excl. today)
                and close > highest high of prior 20 (excl. today)
  dualLow       day GG<10 and weekly GG<10 (live week; dualLowClosed
                uses the last closed week)
  weekly blue/newBlue/turnUp/turnDownHigh: same shapes on weekly
                bars with weekly MA271; computed twice: weekly_live
                (incl. current partial week) and weekly_closed (last
                completed week only)
  fLowRise/fExitUp/fStrong/fNearMa: our four extra filters, unchanged.

Cron (America/New_York, CRON_TZ): 16:20 post-close, 17:50 retry (+90m),
08:30 next day pre-open fill. Request spacing >= 1.5s. A full 1500
round is >=37.5 min by spacing alone (~54 min at the measured 500/18min
rate); deployment scheduling is a separate ticket.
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
UNIVERSE_SIZE = 1500
LONG_DAYS = 2350          # ~6.4y cached history (271 weeks = 1897d + buffer)
CACHE_V = 2               # v1 = legacy 2y cache, auto-backfilled once

# Recommended CSV export columns for the frontend (collect.py itself
# writes JSON only; keep in sync with SCHEMA_V15.md).
EXPORT_FIELDS = [
    "rank", "s", "name", "date", "close", "chg", "gg", "prevGG",
    "wgg", "blue", "status", "signal", "bottomEvent", "turnUp",
    "confirm", "turnDownHigh", "volBreak", "dualLow", "ma", "dev",
    "streak", "recent10", "wDate", "wBlue", "wSignal",
    "fLowRise", "fExitUp", "fStrong", "fNearMa",
]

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

# ---------------- tri-state logic ----------------
def t_and(*conds):
    """Kleene AND: False if any False, None if any unknown, else True."""
    if any(c is False for c in conds):
        return False
    if any(c is None for c in conds):
        return None
    return True

def t_not(c):
    return None if c is None else (not c)

def _lt(v, x):
    return None if v is None else v < x

def _ge(v, x):
    return None if v is None else v >= x

def _gt(v, x):
    return None if v is None else v > x

def _le(v, x):
    return None if v is None else v <= x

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

def week_monday(d):
    return d - timedelta(days=d.weekday())

def week_is_closed(last_bar_date, target):
    """True if the natural week containing last_bar_date has no session
    left after `target` (Friday, or Thu when Fri is a holiday, or the
    bar's week is entirely before target's week). Calendar-based, so a
    stale stock in a finished week still counts as closed; its weekly
    `date` field shows the staleness."""
    if week_monday(last_bar_date) < week_monday(target):
        return True
    d = target + timedelta(days=1)
    sunday = week_monday(target) + timedelta(days=6)
    while d <= sunday:
        if is_session(d):
            return False
        d += timedelta(days=1)
    return True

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
    out.sort(key=lambda x: (-x["cap"], x["symbol"]))
    if len(out) < UNIVERSE_SIZE:
        raise ValueError(f"nasdaq universe too small: {len(out)}")
    return out[:UNIVERSE_SIZE], "Nasdaq 市值榜"

def _parse_sa_rows(html):
    out = []
    for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", html, re.S)[1:]:
        cells = [re.sub(r"<[^>]+>", "", c).strip()
                 for c in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", tr, re.S)]
        if len(cells) < 4:
            continue
        sym, name, cap = cells[1].upper(), cells[2], parse_cap(cells[3])
        if sym and cap:
            out.append({"symbol": sym, "name": name, "cap": cap})
    return out

def universe_stockanalysis():
    """Mega/large/mid/small-cap lists, 500 rows per page (?page=N).
    Bands descend by cap and each page is cap-sorted, so stopping once
    we hold a buffer over 1500 cannot drop a true top-1500 name."""
    out, seen = [], set()
    for slug in ("mega-cap-stocks", "large-cap-stocks",
                 "mid-cap-stocks", "small-cap-stocks"):
        page = 1
        while len(out) < UNIVERSE_SIZE + 200 and page <= 6:
            url = f"https://stockanalysis.com/list/{slug}/"
            if page > 1:
                url += f"?page={page}"
            rows = _parse_sa_rows(fetch(url))
            new = 0
            for r in rows:
                if r["symbol"] not in seen:
                    seen.add(r["symbol"])
                    out.append(r)
                    new += 1
            if len(rows) < 500 or new == 0:
                break
            page += 1
        if len(out) >= UNIVERSE_SIZE + 200:
            break
    out.sort(key=lambda x: (-x["cap"], x["symbol"]))
    if len(out) < 1000:
        raise ValueError(f"stockanalysis universe too small: {len(out)}")
    return out[:UNIVERSE_SIZE], "Stock Analysis 市值榜"

def load_universe():
    """Refresh at most weekly; Nasdaq first, Stock Analysis fallback,
    last-good cache if both fail. A legacy 500-row cache is not fresh
    and forces one refresh to the 1500 mother pool."""
    path = os.path.join(CACHE, "universe.json")
    cached = None
    if os.path.exists(path):
        try:
            cached = json.load(open(path))
        except Exception:
            cached = None
    if cached and (date.today() - date.fromisoformat(cached["asOf"])).days < 6 \
            and len(cached.get("rows", [])) >= 1000:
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

def fetch_bars(sym, rng=None, period=None):
    """period=(start_date, end_date_exclusive) uses period1/period2
    (Yahoo has no 6y range); otherwise range=rng."""
    url = ("https://query1.finance.yahoo.com/v8/finance/chart/"
           + urllib.parse.quote(yahoo_symbol(sym), safe=""))
    if period:
        p1 = int(datetime.combine(period[0], datetime.min.time(),
                                  tzinfo=timezone.utc).timestamp())
        p2 = int(datetime.combine(period[1], datetime.min.time(),
                                  tzinfo=timezone.utc).timestamp())
        url += f"?period1={p1}&period2={p2}"
    else:
        url += f"?range={rng or '2y'}"
    url += "&interval=1d&includePrePost=false&events=div,split"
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

def fetch_bars_long(sym, target):
    return fetch_bars(sym, period=(target - timedelta(days=LONG_DAYS),
                                   target + timedelta(days=2)))

def load_bars(sym, target):
    """Cache v2 holds ~6.4y. Legacy v1 (2y) caches are backfilled once
    with a long fetch merged over them; afterwards 1mo incremental
    refresh, full long refetch when the adjustment factor of
    overlapping bars changed (split/dividend re-basing)."""
    path = os.path.join(CACHE, "bars", yahoo_symbol(sym) + ".json")
    cached, cache_v = {}, 0
    if os.path.exists(path):
        try:
            raw = json.load(open(path))
            cached = {b[0]: b for b in raw["bars"]}
            cache_v = raw.get("v", 1)
        except Exception:
            cached, cache_v = {}, 0
    if cached and cache_v >= CACHE_V and max(cached) >= target.isoformat():
        # already have the target session; still refresh weekly for corrections
        age_days = (date.today() - date.fromisoformat(max(cached))).days
        if age_days < 4:
            return sorted(cached.values()), "cache"
    if not cached or cache_v < CACHE_V:
        fresh = fetch_bars_long(sym, target)
    else:
        fresh = fetch_bars(sym, "1mo")
        changed = any(
            b[0] in cached and cached[b[0]][4] and b[4] and
            abs((b[5] / b[4]) / (cached[b[0]][5] / cached[b[0]][4]) - 1) > 1e-6
            for b in fresh)
        if changed:
            fresh = fetch_bars_long(sym, target)
            cached = {}
    for b in fresh:
        cached[b[0]] = b
    bars = sorted(cached.values())
    cutoff = (target - timedelta(days=LONG_DAYS)).isoformat()
    bars = [b for b in bars if b[0] >= cutoff]
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w") as f:
        json.dump({"v": CACHE_V, "bars": bars}, f)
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

def weekly_bars_keyed(bars):
    """bars: adjusted [date,o,h,l,c,vol]. Natural-week aggregation.
    Returns [{monday, date, o,h,l,c,v}] sorted; date = last session
    of that week present in the data."""
    weeks = {}
    for b in bars:
        d = date.fromisoformat(b[0])
        key = week_monday(d)
        if key not in weeks:
            weeks[key] = {"monday": key, "date": b[0], "o": b[1],
                          "h": b[2], "l": b[3], "c": b[4], "v": b[5]}
        else:
            w = weeks[key]
            w["date"] = b[0]
            w["h"] = max(w["h"], b[2]); w["l"] = min(w["l"], b[3])
            w["c"] = b[4]; w["v"] += b[5]
    return [weeks[k] for k in sorted(weeks)]

def weekly_bars(bars):
    return [[w["date"], w["o"], w["h"], w["l"], w["c"], w["v"]]
            for w in weekly_bars_keyed(bars)]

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

def daily_event_flags(gg, ma, closes, highs, vols):
    """V15 daily event series (tri-state). gg/ma may contain None.
    Returns dict of lists aligned with the bars."""
    n = len(closes)
    turn_up, bottom, turn_down = [], [], []
    vol_break, vol_ratio, prev_high20 = [], [], []
    for i in range(n):
        prev_gg = gg[i - 1] if i >= 1 else None
        prev2_gg = gg[i - 2] if i >= 2 else None
        above = None if ma[i] is None else closes[i] > ma[i]
        turn_up.append(t_and(_lt(prev_gg, 10), _ge(gg[i], 10), above))
        # >=2 straight days GG<10 then first day back >=10: yesterday
        # and the day before both <10, today >=10. Missing gg[i-2]
        # (series start / warm-up) -> unknown, not a hit.
        bottom.append(t_and(_lt(prev2_gg, 10), _lt(prev_gg, 10),
                            _ge(gg[i], 10), above))
        # equal 90 counts as broken (<=), deliberate
        turn_down.append(t_and(_gt(prev_gg, 90), _le(gg[i], 90)))
        if i < 20 or any(v is None for v in vols[i - 20:i + 1]):
            vol_break.append(None); vol_ratio.append(None)
            prev_high20.append(None)
        else:
            base = sum(vols[i - 20:i]) / 20.0   # prior 20, excl. today
            ph = max(highs[i - 20:i])           # prior 20, excl. today
            prev_high20.append(ph)
            if base <= 0:
                vol_break.append(None); vol_ratio.append(None)
            else:
                ratio = vols[i] / base
                vol_ratio.append(ratio)
                vol_break.append(ratio >= 1.5 and closes[i] > ph)
    confirm, confirm_from = [], []
    for i in range(n):
        definite_from, possible = None, i < 3
        for s in (i - 1, i - 2, i - 3):        # 1-3 sessions after turnUp
            if s < 0:
                continue
            if closes[i] <= highs[s]:
                continue                        # no break today via s
            if any(closes[k] > highs[s] for k in range(s + 1, i)):
                continue                        # already confirmed earlier
            if turn_up[s] is True:
                if definite_from is None:
                    definite_from = s           # most recent origin
            elif turn_up[s] is None:
                possible = True                 # might have been a turnUp
        if definite_from is not None:
            confirm.append(True); confirm_from.append(definite_from)
        elif possible:
            confirm.append(None); confirm_from.append(None)
        else:
            confirm.append(False); confirm_from.append(None)
    return {"turnUp": turn_up, "bottomEvent": bottom,
            "turnDownHigh": turn_down, "volBreak": vol_break,
            "volRatio": vol_ratio, "prevHigh20": prev_high20,
            "confirm": confirm, "confirmFrom": confirm_from}

def weekly_flags_at(idx, wgg, wcloses, wma271):
    """Weekly signal set for week `idx` (tri-state). wma271 entries are
    None until 271 weekly closes exist."""
    if idx < 0 or idx >= len(wgg):
        return {"gg": None, "prevGG": None, "ma271": None, "ggLow": None,
                "blue": None, "newBlue": None, "turnUp": None,
                "turnDownHigh": None}
    g = wgg[idx]
    pg = wgg[idx - 1] if idx >= 1 else None
    m = wma271[idx]
    above = None if m is None else wcloses[idx] > m
    blue = t_and(_lt(g, 10), above)
    if idx >= 1:
        pm = wma271[idx - 1]
        prev_blue = t_and(_lt(pg, 10),
                          None if pm is None else wcloses[idx - 1] > pm)
    else:
        prev_blue = None
    return {
        "gg": g, "prevGG": pg, "ma271": m, "ggLow": _lt(g, 10),
        "blue": blue,
        "newBlue": t_and(blue, t_not(prev_blue)),
        "turnUp": t_and(_lt(pg, 10), _ge(g, 10), above),
        "turnDownHigh": t_and(_gt(pg, 90), _le(g, 90)),  # <=90 broken
    }

def daily_signal_label(confirm, turn_up, bottom, new_blue, blue,
                       turn_down, vol_break):
    """Single label by priority: 确认 > 初反 > 底部变蓝 > 新变蓝 > 蓝底
    > 高位拐头 > 放量突破 > 未蓝/不足. Note bottomEvent implies
    turnUp, so 底部变蓝 is shadowed here; the boolean fields remain
    authoritative for filtering."""
    for flag, label in ((confirm, "确认"), (turn_up, "初反"),
                        (bottom, "底部变蓝"), (new_blue, "新变蓝"),
                        (blue, "蓝底"), (turn_down, "高位拐头"),
                        (vol_break, "放量突破")):
        if flag is True:
            return label
    return "未蓝" if blue is False else "不足"

def weekly_signal_label(wf):
    """Priority: 周新变蓝 > 周线蓝底 > 周拐头向上 > 周拐头向下 >
    周低值 (GG<10 but blue unknown/unmet) > 未知/—. GG unknown: 不足."""
    if wf["gg"] is None:
        return "不足"
    if wf["newBlue"] is True:
        return "周新变蓝"
    if wf["blue"] is True:
        return "周线蓝底"
    if wf["turnUp"] is True:
        return "周拐头向上"
    if wf["turnDownHigh"] is True:
        return "周拐头向下"
    if wf["gg"] < 10:
        return "周低值"
    if wf["turnUp"] is None and wf["prevGG"] is not None \
            and wf["prevGG"] < 10:
        return "未知"
    return "—"

def analyze(sym, name, rank, cap, raw_bars, target):
    """Returns (row, detail). GG/MA271/daily signals on the trailing
    ~2y slice (calibration seeding); weekly MA271 from full history."""
    bars_all = [b for b in raw_bars if b[0] <= target.isoformat()]
    try:
        start = target.replace(year=target.year - 2)
    except ValueError:  # Feb 29
        start = target.replace(year=target.year - 2, day=28)
    bars = [b for b in bars_all if b[0] >= start.isoformat()]
    row = {"s": sym, "name": name, "rank": rank, "cap": cap,
           "date": bars[-1][0] if bars else None, "bars": len(bars),
           "barsLong": len(bars_all),
           "close": None, "chg": None, "gg": None, "prevGG": None,
           "ggDelta": None, "ggLow": None, "wgg": None,
           "status": "不足", "blue": None, "newBlue": None,
           "streak": None, "streakLB": False, "streak2": None,
           "recent10": [], "r3": False, "r5": False, "r10": False,
           "signal": "不足", "bottomEvent": None, "turnUp": None,
           "confirm": None, "confirmFrom": None, "confirmHigh": None,
           "turnDownHigh": None, "volBreak": None, "volRatio": None,
           "prevHigh20": None, "dualLow": None, "dualLowClosed": None,
           "ma": None, "dev": None, "spark": [],
           "wDate": None, "wBlue": None, "wNewBlue": None,
           "wTurnUp": None, "wTurnDownHigh": None, "wMa271": None,
           "wSignal": "不足", "weekly_live": None, "weekly_closed": None,
           "fLowRise": None, "fExitUp": None, "fStrong": None,
           "fNearMa": None}
    if not bars:
        row["reason"] = "日线不足"
        return row, None
    row["close"] = round(bars[-1][4], 4)
    if len(bars) >= 2 and bars[-2][5]:
        row["chg"] = bars[-1][5] / bars[-2][5] - 1
    # anchor adjusted OHLC to the last raw close scale (full history,
    # so weekly MA271 and daily prices share one scale)
    last = bars_all[-1]
    anchor = (last[5] / last[4]) if last[4] else 1.0
    adj_all = []
    for b in bars_all:
        f = ((b[5] / b[4]) / anchor) if b[4] else 1.0
        adj_all.append([b[0], b[1] * f, b[2] * f, b[3] * f, b[4] * f, b[6]])
    adj = adj_all[len(adj_all) - len(bars):]
    closes = [b[4] for b in adj]
    highs = [b[2] for b in adj]
    vols = [b[5] for b in adj]
    n = len(adj)
    i = n - 1
    # legacy guard: <56 daily bars -> GG unknown (original import min)
    gg = gg_series([(b[2], b[3], b[4]) for b in adj]) if n >= 56 \
        else [None] * n
    ma = ma_series(closes)
    blue = [None] * n
    for j in range(n):
        if gg[j] is not None and ma[j] is not None:
            blue[j] = gg[j] < 10 and closes[j] > ma[j]
    events = daily_event_flags(gg, ma, closes, highs, vols)

    # weekly: GG from 2y slice, MA271 from long history by Monday key
    wk = weekly_bars_keyed(adj)
    wgg = gg_series([(w["h"], w["l"], w["c"]) for w in wk]) \
        if len(wk) >= 56 else [None] * len(wk)
    wk_long = weekly_bars_keyed(adj_all)
    long_closes = [w["c"] for w in wk_long]
    wma_long = ma_series(long_closes, 271)
    wma_by_monday = {w["monday"]: (wma_long[p], p + 1)
                     for p, w in enumerate(wk_long)}
    wcloses = [w["c"] for w in wk]
    wma = [wma_by_monday[w["monday"]][0] for w in wk]

    def weekly_obj(idx, provisional):
        wf = weekly_flags_at(idx, wgg, wcloses, wma)
        obj = {"date": wk[idx]["date"] if 0 <= idx < len(wk) else None,
               "gg": wf["gg"], "prevGG": wf["prevGG"],
               "ma271": None if wf["ma271"] is None else round(wf["ma271"], 4),
               "ggLow": wf["ggLow"], "blue": wf["blue"],
               "newBlue": wf["newBlue"], "turnUp": wf["turnUp"],
               "turnDownHigh": wf["turnDownHigh"],
               "signal": weekly_signal_label(wf),
               "provisional": provisional,
               "weeks": wma_by_monday[wk[idx]["monday"]][1]
                        if 0 <= idx < len(wk) else 0}
        return obj

    closed = week_is_closed(date.fromisoformat(bars[-1][0]), target)
    live_idx = len(wk) - 1
    closed_idx = live_idx if closed else live_idx - 1
    row["weekly_live"] = weekly_obj(live_idx, not closed)
    row["weekly_closed"] = weekly_obj(closed_idx, False)
    wl = row["weekly_live"]
    row["wgg"] = wl["gg"]
    row["wDate"] = wl["date"]
    row["wBlue"] = wl["blue"]
    row["wNewBlue"] = wl["newBlue"]
    row["wTurnUp"] = wl["turnUp"]
    row["wTurnDownHigh"] = wl["turnDownHigh"]
    row["wMa271"] = wl["ma271"]
    row["wSignal"] = wl["signal"]

    row["gg"] = gg[i]
    row["ggLow"] = _lt(gg[i], 10)
    row["prevGG"] = gg[i - 1] if i >= 1 else None
    if gg[i] is not None and gg[i - 1] is not None:
        row["ggDelta"] = gg[i] - gg[i - 1]
    row["ma"] = ma[i]
    if ma[i]:
        row["dev"] = closes[i] / ma[i] - 1
    row["blue"] = blue[i]
    row["newBlue"] = t_and(blue[i],
                           t_not(blue[i - 1] if i >= 1 else None))
    # status machine: unknown never counts as not-blue (legacy)
    if blue[i] is None:
        row["status"] = "不足"
    elif not blue[i]:
        row["status"] = "未蓝"
        row["streak"] = 0
    else:
        prev = blue[i - 1] if i >= 1 else None
        row["status"] = "新变蓝" if prev is False else "持续蓝"
        streak = 0
        j = i
        while j >= 0 and blue[j]:
            streak += 1
            j -= 1
        row["streak"] = streak
        row["streakLB"] = j < 0 or blue[j] is None
    if row["streak"] is not None:
        row["streak2"] = True if row["streak"] >= 2 else (
            None if row["streak"] == 1 and row["streakLB"] else False)
    # fresh-blue events in last 3/5/10 sessions incl. today, exits still count
    fresh_idx = [j for j in range(1, n)
                 if blue[j] and blue[j - 1] is False]
    for nn, key in ((3, "r3"), (5, "r5"), (10, "r10")):
        row[key] = any(j > i - nn for j in fresh_idx)
    row["recent10"] = [adj[j][0] for j in fresh_idx if j > i - 10][::-1]
    row.update(filter_flags(
        gg[i], row["prevGG"], blue[i], blue[i - 1] if i >= 1 else None,
        row["wgg"], ma[i], ma[i - 20] if i >= 20 else None, closes[i]))
    row["bottomEvent"] = events["bottomEvent"][i]
    row["turnUp"] = events["turnUp"][i]
    row["confirm"] = events["confirm"][i]
    cf = events["confirmFrom"][i]
    if cf is not None:
        row["confirmFrom"] = adj[cf][0]
        row["confirmHigh"] = round(highs[cf], 4)
    row["turnDownHigh"] = events["turnDownHigh"][i]
    row["volBreak"] = events["volBreak"][i]
    if events["volRatio"][i] is not None:
        row["volRatio"] = round(events["volRatio"][i], 4)
    if events["prevHigh20"][i] is not None:
        row["prevHigh20"] = round(events["prevHigh20"][i], 4)
    row["dualLow"] = t_and(row["ggLow"], wl["ggLow"])
    row["dualLowClosed"] = t_and(row["ggLow"],
                                 row["weekly_closed"]["ggLow"])
    row["spark"] = [round(c, 4) for c in closes[-20:]]
    row["signal"] = daily_signal_label(
        row["confirm"], row["turnUp"], row["bottomEvent"],
        row["newBlue"], blue[i], row["turnDownHigh"], row["volBreak"])
    if n < 56:
        row["reason"] = "日线不足"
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
    scopes = {}
    for nn in (500, 1000, 1500):
        sub = [r for r in rows if (r["rank"] or 0) <= nn]
        scopes[str(nn)] = {
            "listed": len(sub),
            "valid": sum(1 for r in sub if r["date"] == target.isoformat())}
    counts = {"listed": len(rows), "valid": valid, "dayGG": day_gg,
              "weekGG": week_gg, "skipped": len(rows) - valid,
              "scopes": scopes, "reasons": reasons}
    print(f"target={target} listed={len(rows)} valid={valid} dayGG={day_gg} "
          f"weekGG={week_gg} fetched={fetched} cache={cached_n} "
          f"elapsed={time.time()-t0:.0f}s reasons={reasons}")
    # publish guard: never replace a good snapshot with a broken one
    if os.path.exists(OUT):
        try:
            prev = json.load(open(OUT))
            prev_counts = prev.get("counts", {})
            prev_listed = prev_counts.get("listed") or len(prev.get("rows", []))
            prev_ratio = (prev_counts.get("valid", 0) / prev_listed
                          if prev_listed else 0)
            if rows and valid < len(rows) * 0.9 \
                    and prev.get("targetSession", "") >= target.isoformat() \
                    and prev_ratio > valid / len(rows):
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
        "schema": 2,
        "formulaVersion": "gg55-cal-v1",
        "signalVersion": "v15-merged-1",
        "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "targetSession": target.isoformat(),
        "universeSource": source, "universeAsOf": uni_asof,
        "universeSize": len(rows),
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
