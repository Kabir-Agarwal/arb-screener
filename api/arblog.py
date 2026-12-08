"""Server-side funded-trades scan for the live paper-PNL logger.

Runs on Vercel (US egress), so it reaches Binance P2P even when the user's
home network cannot. One call = one tradable-moment reading, optionally
written to Supabase. PAPER / analysis only; never trades or moves money.
"""
import os
import json
import datetime
import concurrent.futures
from urllib.request import Request, urlopen

COINS = ["BTC", "ETH", "SOL", "XRP", "DOGE", "BNB", "ADA", "TRX", "LTC", "SHIB",
         "LINK", "AVAX", "DOT", "BCH", "XLM", "ATOM", "NEAR", "APT", "ARB", "UNI"]
FEE_BIN = 0.001
FEE_CDX = 0.002
FEE_WZX = 0.0
TDS = 0.01
BAND = 1.01

# Supabase (jelly-engine project): anon key, RLS-restricted to INSERT on arb_live_log.
# Supabase anon keys are public by design (security is enforced by row-level security),
# so shipping it in server code is safe. Overridable via environment if ever needed.
SUPABASE_URL = os.environ.get("SUPABASE_URL") or "https://isaowkyefkltjidduacs.supabase.co"
SUPABASE_KEY = os.environ.get("SUPABASE_KEY") or "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImlzYW93a3llZmtsdGppZGR1YWNzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ5Mzk3MzksImV4cCI6MjExMDUxNTczOX0.Gp8zatjRKWMzuIXHddUZm973IVtZi1guyxfnZWSUyCw"


def _g(url, data=None, headers=None):
    req = Request(url, data=data, headers=headers or {"User-Agent": "Mozilla/5.0"})
    with urlopen(req, timeout=10) as response:
        return json.load(response)


def _p2p_offers():
    try:
        body = json.dumps({"fiat": "INR", "asset": "USDT", "tradeType": "BUY",
                           "page": 1, "rows": 20, "payTypes": [], "publisherType": None}).encode()
        data = _g("https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search", body,
                  {"Content-Type": "application/json", "User-Agent": "Mozilla/5.0"})
        offers = []
        for entry in data.get("data", []):
            ad = entry["adv"]
            price = float(ad["price"])
            low = float(ad["minSingleTransAmount"])
            high = float(ad["dynamicMaxSingleTransAmount"])
            surplus = float(ad.get("surplusAmount", 0) or 0)
            if low > 500:
                continue
            offers.append((price, min(high, surplus * price)))
        offers.sort()
        return offers
    except Exception:
        return []


def _binance_asks():
    try:
        return {r["symbol"]: float(r["askPrice"])
                for r in _g("https://data-api.binance.vision/api/v3/ticker/bookTicker")}
    except Exception:
        return {}


def _coindcx_bids(coin):
    try:
        data = _g("https://public.coindcx.com/market_data/orderbook?pair=I-%s_INR" % coin)
        return sorted(([float(p), float(q)] for p, q in data.get("bids", {}).items()), reverse=True)
    except Exception:
        return None


def _wazirx_bids(coin):
    try:
        data = _g("https://api.wazirx.com/sapi/v1/depth?symbol=%sinr&limit=50" % coin.lower())
        return sorted(([float(p), float(q)] for p, q in data.get("bids", [])), reverse=True)
    except Exception:
        return None


def _depth_walk(bids, qty, fee):
    got, remaining = 0.0, qty
    for price, size in bids:
        take = min(remaining, size)
        got += take * price
        remaining -= take
        if remaining <= 1e-12:
            break
    return got * (1 - fee) * (1 - TDS) if remaining <= 1e-9 else None


def _net(ask, bids, fee, rate, cap):
    if not ask or not bids:
        return None
    top = bids[0][0]
    if top <= 0:
        return None
    qty = cap / top
    inr = _depth_walk(bids, qty, fee)
    if inr is None:
        return None
    return inr - (qty * ask * (1 + FEE_BIN)) * rate


def reading():
    """One tradable-moment snapshot of the funded trades + their paper profit."""
    now = datetime.datetime.now(datetime.timezone.utc).isoformat()
    offers = _p2p_offers()
    if not offers:
        return {"ts": now, "ok": False, "err": "p2p_unreachable",
                "funded_k": 0, "profit": 0.0, "coins": "", "p2p_rate": None, "pool": 0}
    rate, best_cap = offers[0]
    cap = min(500.0, best_cap)
    pool = sum(c for price, c in offers if price <= rate * BAND)
    max_trades = int(pool // cap) if cap > 0 else 0
    asks = _binance_asks()

    def route_pair(coin):
        return [("CoinDCX", _coindcx_bids(coin), FEE_CDX), ("WazirX", _wazirx_bids(coin), FEE_WZX)]

    rows = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as pool_ex:
        books = dict(zip(COINS, pool_ex.map(route_pair, COINS)))
    for coin in COINS:
        ask = asks.get(coin + "USDT")
        for venue, bids, fee in books[coin]:
            value = _net(ask, bids, fee, rate, cap)
            if value is not None:
                rows.append((value, coin, venue))
    rows.sort(reverse=True)
    positive = [r for r in rows if r[0] > 0.5]
    booked = positive[:min(max_trades, len(positive))]
    profit = round(sum(r[0] for r in booked), 2)
    coins = "; ".join("%s:%s:%.2f" % (c, v, n) for n, c, v in booked)
    return {"ts": now, "ok": True, "funded_k": len(booked), "profit": profit,
            "coins": coins, "p2p_rate": round(rate, 2), "pool": round(pool), "npos": len(positive)}


def log_reading():
    """Take a reading and append it to Supabase (if configured). Returns the reading."""
    row = reading()
    url, key = SUPABASE_URL, SUPABASE_KEY
    if url and key:
        try:
            body = json.dumps({k: row[k] for k in ("ts", "funded_k", "profit", "coins", "p2p_rate", "pool")}).encode()
            req = Request(url.rstrip("/") + "/rest/v1/arb_live_log", data=body, method="POST",
                          headers={"apikey": key, "Authorization": "Bearer " + key,
                                   "Content-Type": "application/json", "Prefer": "return=minimal"})
            with urlopen(req, timeout=8) as response:
                response.read()
            row["saved"] = True
        except Exception as exc:
            row["saved"] = False
            row["save_err"] = str(exc)[:120]
    else:
        row["saved"] = False
        row["save_err"] = "no_supabase_env"
    return row
