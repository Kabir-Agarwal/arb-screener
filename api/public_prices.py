"""Public snapshots for sites without an active browser market-data stream."""
from concurrent.futures import ThreadPoolExecutor
from math import isfinite
from threading import Lock
import time

from market_stats import public_json

URLS = {
    "SunCrypto": "https://suncrypto.in/public/tickers",
    "ZebPay": "https://www.zebapi.com/api/v1/market",
    "Unocoin": "https://api.unocoin.com/api/v1/exchange/tickers",
    "ArthBit": "https://api.arthbit.com/v1/ticker/",
    "BuyUcoin": "https://api.buyucoin.com/ticker/v1.0/liveData",
    "MEXC": "https://api.mexc.com/api/v3/ticker/24hr",
}
_lock = Lock()
_cache = {}
_previous = {}
_refresh_at = 0.0


def tickers(venue, data):
    if venue == "ArthBit":
        for entry in data:
            for key, row in entry.get("tickers", {}).items():
                if str(row.get("is_frozen")) == "0":
                    quote, coin = key.split("_")
                    yield coin + quote, row.get("last_price"), None
        return
    if venue == "BuyUcoin":
        for row in data.get("data") or []:
            if row.get("isActive") is True:
                yield row["baseCurrency"] + row["quoteCurrency"], row.get("LTRate"), None
        return
    for row in data:
        if venue == "MEXC":
            # closeTime is the rolling stats window end, not the last trade.
            yield row["symbol"], row.get("lastPrice"), None
        elif venue == "ZebPay":
            yield row["pair"], row.get("market"), None
        else:
            yield row.get("Trading_pairs") or row.get("ticker_id"), row.get("last_price"), None


def retrieve(venue, pairs, previous):
    try:
        data = public_json(URLS[venue])
        observed = int(time.time()*1000)
        rows = []
        for symbol, raw, stamp in tickers(venue, data):
            key = str(symbol).replace("-", "").replace("_", "").upper()
            if key not in pairs:
                continue
            try:
                price = float(raw)
            except (TypeError, ValueError):
                continue
            if not isfinite(price) or price <= 0:
                continue
            old = previous.get((venue, key))
            changed = None
            if stamp:
                changed = int(stamp)
            elif old and observed - old["observed"] <= 30000:
                changed = observed if old["price"] != price else old["time"]
            coin, quote = pairs[key]
            rows.append(dict(name=venue, coin=coin, quote=quote, price=price,
                             time=changed, observed=observed))
        return rows, "Polling public REST" if rows else "No active watchlist prices"
    except (ValueError, TypeError, KeyError, OSError):
        return [], "Public REST unavailable"


def price_snapshot(coins):
    global _cache, _previous, _refresh_at
    with _lock:
        if _cache and time.monotonic() < _refresh_at:
            return _cache
        pairs = {coin+quote: (coin, quote) for coin in coins for quote in ("INR","USDT","USD","USDC")}
        rows, status = [], {}
        with ThreadPoolExecutor(max_workers=len(URLS)) as pool:
            jobs = {v: pool.submit(retrieve, v, pairs, _previous) for v in URLS}
            for name, job in jobs.items():
                batch, status[name] = job.result()
                rows.extend(batch)
        _previous = {(r["name"], r["coin"]+r["quote"]): r for r in rows}
        _cache = {"prices": rows, "status": status}
        _refresh_at = time.monotonic()+4
        return _cache
