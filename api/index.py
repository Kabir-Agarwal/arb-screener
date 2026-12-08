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


LOGGER_PAGE = """<!doctype html><html><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<title>Arb Live Logger</title><style>
body{margin:0;background:#0a0e14;color:#e6edf3;font:15px/1.5 -apple-system,Segoe UI,Roboto,sans-serif}
.wrap{max-width:640px;margin:0 auto;padding:24px 16px}
h1{font-size:19px;margin:0 0 4px}.sub{color:#8b9aa8;font-size:13px;line-height:1.5}
.card{background:#121820;border:1px solid #1e2730;border-radius:12px;padding:16px;margin:14px 0}
.k{color:#8b9aa8;font-size:12px;text-transform:uppercase;letter-spacing:.5px}
.v{font:600 26px ui-monospace,Menlo,monospace;margin-top:3px}
.dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:#36d399;margin-right:7px;animation:pl 2s infinite;vertical-align:middle}
@keyframes pl{0%,100%{opacity:1}50%{opacity:.3}}
.row{display:flex;gap:12px}.row .card{flex:1}small{color:#8b9aa8}.err{color:#f87171}
#log{font:12px ui-monospace,Menlo,monospace;color:#8b9aa8;white-space:pre-wrap;max-height:42vh;overflow:auto;margin-top:6px}
</style></head><body><div class=wrap>
<h1><span class=dot></span>Arb Live Logger</h1>
<div class=sub>Keep this tab open on any device. Every ~30s it records one tradable-moment reading to your database. The scan runs on the server, so it works even where your network can't reach Binance.</div>
<div class=row><div class=card><div class=k>Readings saved</div><div class=v id=count>0</div></div>
<div class=card><div class=k>Funded now (profit)</div><div class=v id=profit>&mdash;</div></div></div>
<div class=card><div class=k>Status</div><div class=v id=status style=font-size:16px>starting&hellip;</div><small id=detail></small></div>
<div class=card><div class=k>Recent</div><div id=log></div></div>
</div><script>
let n=0;const el=id=>document.getElementById(id);
async function tick(){
  try{
    const r=await fetch('?scanlog=1&t='+Date.now(),{cache:'no-store'});
    const d=await r.json();
    if(d.ok){
      if(d.saved){n++;el('count').textContent=n;}
      el('profit').textContent='Rs'+d.profit+'  ('+d.funded_k+')';
      el('status').textContent=d.saved?'recording':'scan ok, save failed';el('status').className='v'+(d.saved?'':' err');
      el('detail').textContent='p2p Rs'+d.p2p_rate+' \\u00b7 pool Rs'+d.pool+(d.save_err?' \\u00b7 '+d.save_err:'');
      el('log').textContent=(new Date().toLocaleTimeString()+'  funded '+d.funded_k+'  Rs'+d.profit+'  '+(d.coins||'none')+'\\n'+el('log').textContent).slice(0,4000);
    }else{el('status').textContent='scan failed';el('status').className='v err';el('detail').textContent=d.err||'';}
  }catch(e){el('status').textContent='network error';el('status').className='v err';el('detail').textContent=String(e).slice(0,80);}
}
tick();setInterval(tick,30000);
</script></body></html>"""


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
            elif "scanlog" in params:
                from arblog import log_reading
                body = json.dumps(log_reading())
                cache = "no-store"
            elif params.get("view") == ["logger"]:
                body = LOGGER_PAGE
                content_type = "text/html; charset=utf-8"
                cache = "no-store"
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
