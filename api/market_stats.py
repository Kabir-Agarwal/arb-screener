"""Public rolling turnover and a dated INR reference for volume reporting only."""
import concurrent.futures
import json
import math
import threading
import time
from datetime import date, timezone, datetime
from urllib.request import Request, urlopen

_lock = threading.Lock()
_snapshot = {}
_snapshot_at = 0


def public_json(url):
    req = Request(url, headers={"Accept": "application/json", "User-Agent": "ArbScreener/2"})
    with urlopen(req, timeout=6) as response:
        return json.load(response)


def fx_reference():
    data = public_json("https://api.frankfurter.dev/v1/latest?base=USD&symbols=INR")
    age = (datetime.now(timezone.utc).date() - date.fromisoformat(data["date"])).days
    if 0 <= age <= 5 and data["rates"]["INR"] > 0:
        return {"rate": data["rates"]["INR"], "date": data["date"]}


def binance_offer(side):
    # The search side is the customer's action; the returned ad is the counterparty.
    payload = {"page": 1, "rows": 5, "asset": "USDT", "fiat": "INR",
               "tradeType": side, "payTypes": [], "publisherType": "merchant"}
    req = Request("https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search",
                  data=json.dumps(payload).encode(), headers={"Content-Type": "application/json"})
    observed = int(time.time() * 1000)
    with urlopen(req, timeout=4) as response:
        result = json.load(response)
    for entry in result.get("data") or []:
        ad = entry["adv"]
        if (ad["tradeType"] != ("BUY" if side == "SELL" else "SELL") or
                ad["asset"] != "USDT" or ad.get("fiatUnit") != "INR"):
            continue
        rate = float(ad["price"])
        low = float(ad["minSingleTransAmount"])
        high = min(float(ad["maxSingleTransAmount"]), float(ad["surplusAmount"]) * rate)
        if all(math.isfinite(n) for n in (rate, low, high)) and rate > 0 and 0 < low <= high:
            return {"rate": rate, "min": low, "max": high, "venue": "Binance", "firm": False,
                    "time": observed, "methods": [m.get("tradeMethodName", "") for m in ad.get("tradeMethods", [])]}


def p2p_offers():
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        jobs = {pool.submit(binance_offer, side): side.lower() for side in ("BUY", "SELL")}
        offers = {}
        for job, side in jobs.items():
            try:
                offers[side] = job.result()
            except (OSError, ValueError, KeyError, TypeError):
                offers[side] = None
        return offers


def turnovers(venue, coins):
    if venue == "CoinDCX":
        rows = ((t["market"], t["volume"]) for t in public_json("https://api.coindcx.com/exchange/ticker"))
    elif venue == "WazirX":
        rows = ((t["symbol"], float(t["volume"]) * float(t["lastPrice"])) for t in
                public_json("https://api.wazirx.com/sapi/v1/tickers/24hr"))
    elif venue == "Bybit":
        rows = ((t["symbol"], t["turnover24h"]) for t in
                public_json("https://api.bybit.com/v5/market/tickers?category=spot")["result"]["list"])
    elif venue == "KuCoin":
        rows = ((t["symbol"], t["volValue"]) for t in
                public_json("https://api.kucoin.com/api/v1/market/allTickers")["data"]["ticker"])
    else:
        rows = ((t["symbol"], t["quoteVolume"]) for t in
                public_json("https://data-api.binance.vision/api/v3/ticker/24hr?type=FULL"))
    symbols = {a+b for a in coins for b in coins if a != b}
    result = {}
    for name, value in rows:
        symbol = name.replace("-", "").upper()
        if symbol in symbols and value is not None:
            number = float(value)
            if math.isfinite(number) and number >= 0:
                result[symbol] = number
    return result


def snapshot(coins):
    global _snapshot, _snapshot_at
    with _lock:
        if time.monotonic() - _snapshot_at < 30 and _snapshot:
            return _snapshot
        assets = set(coins) | {"USD", "INR", "USDT", "USDC", "FDUSD", "DAI", "TUSD"}
        venues = ("CoinDCX", "WazirX", "Binance", "KuCoin", "Bybit")
        started = time.time()
        with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
            futures = {pool.submit(turnovers, v, assets): v for v in venues}
            fx = pool.submit(fx_reference)
            volumes = {}
            for future in concurrent.futures.as_completed(futures):
                try:
                    volumes[futures[future]] = future.result()
                except (OSError, ValueError, KeyError, TypeError):
                    pass
            try:
                reference = fx.result()
            except (OSError, ValueError, KeyError, TypeError):
                reference = None
        _snapshot = {"time": int(started * 1000), "fx": reference, "volumes": volumes}
        _snapshot_at = time.monotonic()
        return _snapshot
