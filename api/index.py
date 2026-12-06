import json
import subprocess
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parent))
from public_prices import price_snapshot
from market_stats import snapshot, p2p_offers
from scan_mod import SRCS, fetch, gaps, meta_of
from t1 import P as P1
from t2 import P as P2
from t3 import P as P3

MARKET = Path(__file__).resolve().parents[1] / "market"
venues = (MARKET / "venues.json").read_text(encoding="utf-8")
coins = (MARKET / "coins.json").read_text(encoding="utf-8")
relay_url = "/api/coindcx"
def page(markup, modules):
    scripts = "\n".join((MARKET / name).read_text(encoding="utf-8") for name in modules)
    return markup.replace("__LIVE_SCRIPTS__",
        "<script>(()=>{\nconst VENUES=" + venues + ";\nconst COINS=" + coins +
        ";\nconst RELAY_URL=__RELAY_URL__;\n" + scripts + "\n})();</script>")


shared = ("streams.js", "feed-client.js")
monitor = page(P1 + "</style>" + (MARKET / "monitor.html").read_text(encoding="utf-8"),
               (*shared, "price-gaps.js", "price-board.js"))
template = page(P1 + P2 + P3, (*shared, "arbitrage.js", "controls.js", "dashboard.js"))


def scan():
    start = time.monotonic()
    rows, active, total = fetch()
    result = gaps(rows)
    return {"data": result, "meta": meta_of(result, active, total, round(time.monotonic()-start, 1))}


def kucoin_url():
    req = Request("https://api.kucoin.com/api/v1/bullet-public", data=b"", method="POST")
    with urlopen(req, timeout=7) as response:
        data = json.load(response)["data"]
    server = next(s for s in data["instanceServers"] if s["protocol"] == "websocket" and s["encrypt"])
    return {"url": server["endpoint"] + "?" + urlencode({"token": data["token"]})}


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        params = parse_qs(urlsplit(self.path).query)
        status = 200
        content_type = "application/json"
        cache = "no-store"
        try:
            if "kucoin" in params:
                body = json.dumps(kucoin_url())
            elif "prices" in params:
                body = json.dumps(price_snapshot(json.loads(coins)), allow_nan=False)
                cache = "public, s-maxage=4"
            elif "p2p" in params:
                body = json.dumps(p2p_offers(), allow_nan=False)
                cache = "public, s-maxage=10"
            elif "marketStats" in params:
                body = json.dumps(snapshot(json.loads(coins)), allow_nan=False)
                cache = "public, s-maxage=15"
            elif "json" in params:
                body = json.dumps(scan(), separators=(",", ":"))
                cache = "public, s-maxage=3"
            else:
                meta = meta_of([], 0, len(SRCS), 0)
                meta["err"] = ""
                body = (template.replace("__DATA__", "[]").replace("__META__", json.dumps(meta))
                        if params.get("view") == ["routes"] else monitor)
                body = body.replace("__RELAY_URL__", json.dumps(relay_url))
                content_type = "text/html; charset=utf-8"
        except Exception:
            status, body = 503, '{"error":"Market data temporarily unavailable"}'
        payload = body.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Cache-Control", cache)
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    with subprocess.Popen(["node", str(MARKET.parent / "api/coindcx.mjs"), "--local"],
                          stdout=subprocess.PIPE, text=True) as relay:
        try:
            relay_port = int(relay.stdout.readline())
            relay_url = f"http://127.0.0.1:{relay_port}/api/coindcx"
            ThreadingHTTPServer(("127.0.0.1", port), handler).serve_forever()
        finally:
            relay.terminate()
