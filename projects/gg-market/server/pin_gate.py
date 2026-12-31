#!/usr/bin/env python3
"""PIN gate for /projects/gg-market/ (CloudCone only, stdlib only).

nginx auth_request -> GET /auth (200 = session cookie valid, else 401).
Login page + submit -> GET/POST /login (proxied at
/projects/gg-market/login). PIN itself is never stored: config holds a
PBKDF2-HMAC-SHA256 slow hash with random salt. Sessions are 32-byte
random tokens; only their SHA-256 hash + expiry are stored.

Config:  /etc/gg-pin-gate/config.json  (600, outside git)
         {"pin_hash": "pbkdf2_sha256$600000$<salt_b64>$<hash_b64>"}
State:   /var/lib/gg-pin-gate/state.json (600)
         sessions / per-IP failures+lockouts / global attempt log.
Bind:    127.0.0.1:8795 (env GG_PIN_PORT overrides, for tests).

Retry policy: 5 failures per IP within 10 min -> lock 15 min, repeat
offences escalate 30 -> 60 min (level decays after 24 h clean).
Global: >30 login attempts/min across all IPs -> 429 for everyone
(already-authenticated sessions unaffected). Success clears the IP's
failure count. Client IP comes from X-Client-IP (nginx passes
CF-Connecting-IP when present, else $remote_addr); spoofing it via a
direct-origin request can only evade the per-IP lock, the global limit
and the PIN check still apply.
"""
import base64
import hashlib
import hmac
import html
import json
import os
import secrets
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

PORT = int(os.environ.get("GG_PIN_PORT", "8795"))
CONFIG = os.environ.get("GG_PIN_CONFIG", "/etc/gg-pin-gate/config.json")
STATE = os.environ.get("GG_PIN_STATE", "/var/lib/gg-pin-gate/state.json")
COOKIE = "gg_pin_session"
SESSION_TTL = 7 * 24 * 3600
FAIL_WINDOW = 600
FAIL_LIMIT = 5
LOCK_STEPS = [900, 1800, 3600]
GLOBAL_WINDOW = 60
GLOBAL_LIMIT = 30

_lock = threading.Lock()


def load_json(path, default):
    try:
        with open(path) as f:
            return json.load(f)
    except Exception:
        return default


def save_state(state):
    os.makedirs(os.path.dirname(STATE), exist_ok=True)
    tmp = STATE + ".tmp"
    with open(tmp, "w") as f:
        json.dump(state, f)
    os.chmod(tmp, 0o600)
    os.replace(tmp, STATE)


def verify_pin(pin):
    cfg = load_json(CONFIG, {})
    stored = cfg.get("pin_hash", "")
    try:
        algo, iters, salt_b64, hash_b64 = stored.split("$")
        assert algo == "pbkdf2_sha256"
        salt = base64.b64decode(salt_b64)
        expected = base64.b64decode(hash_b64)
        got = hashlib.pbkdf2_hmac("sha256", pin.encode(), salt, int(iters))
        return hmac.compare_digest(got, expected)
    except Exception:
        return False


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def session_ok(state, cookie_header):
    if not cookie_header:
        return False
    for part in cookie_header.split(";"):
        k, _, v = part.strip().partition("=")
        if k == COOKIE and v:
            exp = state.get("sessions", {}).get(token_hash(v))
            return bool(exp and exp > time.time())
    return False


def prune(state, now):
    state["sessions"] = {k: v for k, v in state.get("sessions", {}).items()
                         if v > now}
    state["global"] = [t for t in state.get("global", [])
                       if now - t < GLOBAL_WINDOW]
    for ip, rec in list(state.get("ips", {}).items()):
        rec["fails"] = [t for t in rec.get("fails", [])
                        if now - t < FAIL_WINDOW]
        if (not rec["fails"] and rec.get("lock_until", 0) <= now
                and now - rec.get("last_lock", 0) > 86400):
            del state["ips"][ip]


LOGIN_PAGE = """<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>美股选股器 · 访问码</title>
<style>
body{margin:0;min-height:100dvh;display:grid;place-items:center;
 background:#050b14;color:#e8eef5;
 font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
.card{background:#0b1624;border:1px solid #1c2b3d;border-radius:14px;
 padding:28px 26px;width:min(340px,90vw);text-align:center}
h1{font-size:19px;margin:0 0 6px}
p{color:#8fa3b8;margin:0 0 18px;font-size:13px}
input{width:100%;box-sizing:border-box;text-align:center;font-size:26px;
 letter-spacing:.45em;padding:12px 8px 12px 20px;border-radius:10px;
 border:1px solid #1c2b3d;background:#0e1b2e;color:#e8eef5}
button{width:100%;margin-top:14px;padding:12px;border:0;border-radius:10px;
 background:#3ee6b0;color:#04241a;font-weight:700;font-size:15px;cursor:pointer}
.err{color:#ff6b6b;min-height:22px;margin-top:12px;font-size:13px}
@media(prefers-color-scheme:light){body{background:#eef2f6;color:#16222e}
 .card{background:#fff;border-color:#d3dee8}p{color:#5a6d7f}
 input{background:#f4f8fb;border-color:#d3dee8;color:#16222e}}
</style></head><body>
<form class="card" method="post" action="/projects/gg-market/login" id="f">
<h1>美股选股器</h1><p>输入 6 位访问码</p>
<input name="pin" id="pin" inputmode="numeric" autocomplete="one-time-code"
 pattern="[0-9]{6}" maxlength="6" autofocus aria-label="6 位访问码">
<input type="hidden" name="next" value="__NEXT__">
<button type="submit">进入</button>
<div class="err" role="alert">__ERR__</div>
</form>
<script>
var pin=document.getElementById("pin");
pin.addEventListener("input",function(){
  pin.value=pin.value.replace(/[^0-9]/g,"").slice(0,6);
  if(pin.value.length===6)document.getElementById("f").submit();
});
</script></body></html>"""


def safe_next(nxt):
    if (nxt and nxt.startswith("/projects/gg-market/")
            and not nxt.startswith("//") and "\\" not in nxt
            and "/login" not in nxt):
        return nxt
    return "/projects/gg-market/"


class Handler(BaseHTTPRequestHandler):
    server_version = "gg-pin-gate"

    def log_message(self, fmt, *args):  # never log query/body (PIN safety)
        pass

    def client_ip(self):
        return (self.headers.get("X-Client-IP")
                or self.headers.get("X-Real-IP")
                or self.client_address[0]).strip()

    def send_body(self, code, body, ctype="text/html; charset=utf-8",
                  extra=None):
        data = body.encode() if isinstance(body, str) else body
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "private, no-store")
        self.send_header("X-Robots-Tag", "noindex, nofollow")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(data)

    def login_page(self, nxt, err="", code=200):
        page = (LOGIN_PAGE.replace("__NEXT__", html.escape(nxt, quote=True))
                .replace("__ERR__", html.escape(err)))
        self.send_body(code, page)

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/healthz":
            self.send_body(200, "ok", "text/plain")
            return
        if path == "/auth":
            with _lock:
                state = load_json(STATE, {})
                ok = session_ok(state, self.headers.get("Cookie"))
            self.send_body(200 if ok else 401, "ok" if ok else "unauthorized",
                           "text/plain")
            return
        if path == "/login":
            qs = parse_qs(urlparse(self.path).query)
            nxt = safe_next((qs.get("next") or [""])[0])
            with _lock:
                state = load_json(STATE, {})
                if session_ok(state, self.headers.get("Cookie")):
                    self.send_body(302, "", extra={"Location": nxt})
                    return
            self.login_page(nxt)
            return
        self.send_body(404, "not found", "text/plain")

    def do_POST(self):
        path = urlparse(self.path).path
        if path != "/login":
            self.send_body(404, "not found", "text/plain")
            return
        length = min(int(self.headers.get("Content-Length") or 0), 4096)
        form = parse_qs(self.rfile.read(length).decode("utf-8", "replace"))
        pin = (form.get("pin") or [""])[0].strip()
        nxt = safe_next((form.get("next") or [""])[0])
        ip = self.client_ip()
        now = time.time()
        with _lock:
            state = load_json(STATE, {})
            state.setdefault("sessions", {})
            state.setdefault("ips", {})
            state.setdefault("global", [])
            prune(state, now)
            rec = state["ips"].setdefault(
                ip, {"fails": [], "lock_until": 0, "level": 0, "last_lock": 0})
            if rec["lock_until"] > now:
                wait = int(rec["lock_until"] - now) + 1
                save_state(state)
                self.login_page(
                    nxt, f"尝试次数过多，请 {wait // 60} 分 {wait % 60} 秒后再试",
                    code=429)
                return
            if len(state["global"]) >= GLOBAL_LIMIT:
                save_state(state)
                self.login_page(nxt, "尝试过于频繁，请稍后再试", code=429)
                return
            state["global"].append(now)
            if pin.isdigit() and len(pin) == 6 and verify_pin(pin):
                token = secrets.token_urlsafe(32)
                state["sessions"][token_hash(token)] = now + SESSION_TTL
                state["ips"].pop(ip, None)
                save_state(state)
                cookie = (f"{COOKIE}={token}; Path=/projects/gg-market/; "
                          f"Max-Age={SESSION_TTL}; HttpOnly; Secure; "
                          "SameSite=Lax")
                self.send_body(302, "", extra={"Location": nxt,
                                               "Set-Cookie": cookie})
                return
            rec["fails"].append(now)
            if len(rec["fails"]) >= FAIL_LIMIT:
                step = LOCK_STEPS[min(rec["level"], len(LOCK_STEPS) - 1)]
                rec["level"] = rec["level"] + 1
                rec["lock_until"] = now + step
                rec["last_lock"] = now
                rec["fails"] = []
                save_state(state)
                self.login_page(
                    nxt, f"访问码错误，尝试次数过多，请 {step // 60} 分钟后再试",
                    code=429)
                return
            left = FAIL_LIMIT - len(rec["fails"])
            save_state(state)
            self.login_page(nxt, f"访问码错误，还可尝试 {left} 次", code=401)


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
