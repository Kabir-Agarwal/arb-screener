# Arb Screener

The live dashboard tracks the 14 tickers in `market/coins.json`. The exchange directory contains all 54 supplied legal entities under 53 distinct names. Rario has two entity records. The four additional venues from the original site are OKX, Gate.io, Crypto.com and MEXC.

Choose a spot or perpetual market and quote currency. Each cell identifies the type of price and its age. The directory shows how many of the 14 coins have a fresh quote from each independent feed. CoinSwitch routes through CoinSwitchX, and PLATINX uses Pi42 data. Missing or expired quotes leave the cell empty. Some directory entries offer collectibles, custody, ramps, or APIs without verified public exchange price streams.

The home page ranks the largest observed price difference for each watchlist coin. It includes the 53 requested venues, with a switch for the four original extras. The native quote filters compare like currencies; the combined view translates prices with fresh USDT/INR, USDT/USD and USDC/USDT spot rates. Midpoints and last prices are identified in the matrix. The bid/ask selector uses sized or unsized published books only. Public ticker snapshots supplement streaming quotes. Untimed REST last prices remain display-only until an actual change is observed. Frozen markets and shared liquidity cannot produce an independent comparison.

The optional route calculator is available at `/?view=routes`. The spot matrix compares same-quote books or INR and USDT books using both sides of Binance P2P. The received side, quote age, payment methods and advert limits are visible above the matrix. A manually observed offer overrides its side for 60 seconds. An automatic advertisement is indicative until the user confirms available settlement on a fresh offer. Rates used for converting volume to USD never enter routed returns.

The live engine enumerates both directions of three-asset cycles on each venue. Two-stablecoin loops appear under Cross-quote. Spot conversions include taker fees, 0.5% slippage per spot leg and applicable modeled withholding. Inventory and venue settings apply to this tab. Trade sizing uses the smaller 24h turnover, displayed quantities, all input balances, and applicable advertiser and personal INR limits. When a prerequisite is missing, the route includes the reason. Last-trade REST snapshots and perpetual prices cannot produce an execution highlight.

Run the calculation regressions with `node --test tests/arbitrage.test.cjs`.

## Run locally

Install Node.js 22.12 or newer and Python 3.10 or newer. From the repository root run:

```sh
npm ci
python api/index.py 8000
```

Open http://127.0.0.1:8000. The local server also starts the public CoinDCX relay. The Vercel deployment uses the same Node relay at `/api/coindcx`. Browsers connect directly to other public exchange sockets. KuCoin's public handshake is fetched through the Python endpoint. If a browser cannot upgrade the CoinDCX relay connection it retries over an HTTP event stream backed by the same exchange WebSocket. No exchange API keys are needed.
