# Arb Screener

The live dashboard tracks the 14 tickers in `market/coins.json`. The exchange directory contains all 54 supplied legal entities under 53 distinct names. Rario has two entity records. The four additional venues from the original site are OKX, Gate.io, Crypto.com and MEXC.

Choose a spot or perpetual market and quote currency. Each cell identifies the type of price and its age. The directory shows how many of the 14 coins have a fresh quote from each independent feed. CoinSwitch routes through CoinSwitchX, and PLATINX uses Pi42 data. Missing or expired quotes leave the cell empty. Some directory entries offer collectibles, custody, ramps, or APIs without verified public exchange price streams.

Live spot gaps use a buy ask and a sell bid from different venues, with matching currencies, quotes within five seconds of each other, and a 15% price sanity check. A quote expires after 30 seconds. Net is a trading-fee estimate and is blank when the route includes an unknown fee. Network fees, taxes, transfer delays, balances and market depth at trade size are outside the calculation. Ticker-only and perpetual feeds do not enter spot gaps.

The original market-wide REST scanner continues to discover other coins and applies its own liquidity, fee and INR withholding assumptions. Its refresh time and venue count are separate from WebSocket coverage.

## Run locally

Install Node.js 22.12 or newer and Python 3.10 or newer. From the repository root run:

```sh
npm ci
python api/index.py 8000
```

Open http://127.0.0.1:8000. The local server also starts the public CoinDCX relay. The Vercel deployment uses the same Node relay at `/api/coindcx`. Browsers connect directly to other public exchange sockets. KuCoin's public handshake is fetched through the Python endpoint. If a browser cannot upgrade the CoinDCX relay connection it retries over an HTTP event stream backed by the same exchange WebSocket. No exchange API keys are needed.
