P=r"""th{position:sticky;top:0;background:var(--p2);color:var(--dim);font-weight:600;font-size:11px;text-transform:uppercase;letter-spacing:.5px;cursor:pointer}
th.n,td.n{text-align:right;font-family:var(--m)}tbody tr:hover{background:#151c25}.q{color:var(--dim);font-size:11px}.g{color:var(--acc);font-weight:700}
.tag{font-size:10px;padding:1px 5px;border-radius:4px;border:1px solid var(--ln);color:var(--warn);margin-left:6px}
.foot{color:var(--dim);font-size:11.5px;margin-top:18px;line-height:1.6}
.rk{color:var(--dim);font-family:var(--m);text-align:right;width:34px}tr.trh td{background:#0d131a;cursor:pointer;font-size:12px;padding:9px 10px}tr.trh:hover td{background:#111923}.tg{color:var(--dim);margin-right:4px;font-size:10px}.rng{color:var(--dim);font-size:11px;margin-left:8px}.tc{color:var(--dim);font-size:11px;font-family:var(--m);float:right}
@media(max-width:720px){.st{grid-template-columns:repeat(2,1fr)}.hs{display:none}}
h2{margin:24px 0 8px;font-size:19px}h3{font-size:15px}select{background:var(--p2);border:1px solid var(--ln);color:var(--ink);border-radius:6px;padding:7px}details{margin:18px 0;background:var(--p2);padding:12px;border-radius:8px}summary{cursor:pointer;font-weight:600}#venues{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px;margin-top:14px}#venues small{display:block;color:var(--dim)}#venues a{color:var(--ink)}#wstbl th:first-child,#wstbl td:first-child{position:sticky;left:0;background:var(--p2);z-index:1}#wstbl td{font-variant-numeric:tabular-nums}#wstbl .q{display:block}h2,h3{letter-spacing:-.02em}
#wstbl td.edge{outline:2px solid #94d9a7;outline-offset:-2px}#wstbl td.fill{background:#177448;color:white}#wstbl td.fill .q{color:white}
input,button,select{font:inherit}button{padding:6px 10px;border-radius:6px;border:1px solid var(--ln);background:var(--p);color:var(--ink);cursor:pointer}.bar input[type=number]{width:108px}.scroll{overflow:auto}.guard{color:var(--warn)}#routes td:last-child,#cycles td:last-child{white-space:normal;min-width:180px}#cycles td,#routes td{vertical-align:top}
.best{margin:14px 0;padding:14px 16px;border:2px solid var(--acc);border-radius:10px;background:#0f2a1e;line-height:1.6}.best .lbl{color:var(--acc);font-weight:700;text-transform:uppercase;letter-spacing:.5px;font-size:11px;display:block;margin-bottom:6px}.best b{color:#aff4ce}.best .dim{color:var(--dim);font-size:12px}.best.live{box-shadow:0 0 18px -4px var(--acc)}tr.gm td{background:#0f2a1e}tr.gm td.rk{border-left:3px solid var(--acc)}tr.dm{opacity:.45}.badge{display:inline-block;font-size:9px;font-weight:700;color:#06110c;background:var(--acc);padding:1px 6px;border-radius:4px;margin-left:6px}
</style></head><body><div class=wrap>
<header><div class=logo>A</div><div><h1>Arb Screener</h1><div class=sub>Cross-exchange crypto markets</div></div></header>
<h2>Arbitrage opportunities right now</h2>
<div id=bestArb class=best></div>
<p class=sub id=oppHint></p>
<div class=scroll><table id=oppTable><thead><tr><th class=rk>#</th><th>Arb</th><th>Coin</th><th>Where (buy&rarr;sell)</th><th class=n>Net</th><th class=n>Gross</th><th>Action &middot; prices</th><th class=n>Max profit</th><th class=n>Capital req.</th></tr></thead><tbody id=oppRows></tbody></table></div>
<h2>All exchanges &middot; all coins &middot; live prices (&#8377;)</h2>
<div class=bar><label style=display:none>Market <select id=market></select></label><label>Your P2P cap (INR) <input type=number min=0 step=any id=p2pLimit placeholder="Offer limit"></label><span id=wsstat class=ct></span></div>
<p class=sub id=adStatus aria-live=polite></p>
<details><summary>P2P offers and pre-funded balances</summary>
<h3>USDT / INR offer</h3><p class=sub>Binance advertiser offers load by default. To override one side, enter a currently available all-in offer from the selected venue. Use Sell USDT to cash out and Buy USDT to fund. Offers expire after 60 seconds. Enter a new observation for each side.</p>
<form id=adForm class=bar><label>Venue <select id=adVenue></select></label><label>Your side <select id=adSide><option value=sell>Sell USDT</option><option value=buy>Buy USDT</option></select></label><label>INR per USDT <input required type=number id=adRate min=0.000001 step=any></label><label>Min INR <input required type=number id=adMin min=0 step=any></label><label>Max INR <input required type=number id=adMax min=0.01 step=any></label><label><input type=checkbox id=adFirm> Firm offer and simultaneous settlement confirmed</label><button>Record just-observed offer</button><button type=button id=autoAd>Use live Binance ads</button></form>
<h3>Available inventory</h3><form id=accountForm class=bar><label>Venue <select id=balanceVenue></select></label><label>Asset <select id=balanceAsset></select></label><label>Available units <input type=number id=funds min=0 step=any></label><label>Venue taker fee % <input type=number id=taker min=0 max=10 step=any placeholder="Use model"></label><label><input type=checkbox id=extraTds>Venue withholds 1% on my coin-to-USDT sell</label><button>Save venue settings</button></form><p class=sub id=accountSummary>No balances entered</p><label><input type=checkbox id=ready>I verified my fees, order minimums, increments and simultaneous order access for the markets I use.</label></details>
<p class=sub>Outlined cells identify a positive gross gap. Solid green requires positive net, fresh sized books, sufficient 24h volume and pre-funded inputs. Prices can move before fills. Restoring balances for another cycle can incur additional transfer costs.</p>
<div class=scroll><table id=wstbl><thead id=wshead></thead><tbody id=wsrows></tbody></table></div>
<!-- opportunities are shown in the unified table at the top of the page -->
<p class=sub>Net cash includes modeled taker fees, 0.5% slippage per spot leg and each applicable modeled 1% withholding. P2P uses the all-in offer price. Withholding reduces available cash and may be creditable. Size is capped by displayed depth, confirmed inventory, 24h turnover and P2P limits. Profit is expressed in the starting asset.</p>
<details><summary>Strategies with directional or execution risk</summary><p>Funding and basis carry depend on funding, margin and convergence. Statistical arbitrage depends on a forecast. Latency arbitrage depends on beating other orders to a quote.</p></details>
<details id=venueDirectory><summary>Exchange directory</summary><div id=venues></div></details>
<h2>Market-wide REST scan</h2><p class=sub>Indicative last-trade snapshots. These rows lack synchronized executable depth.</p><p class=sub id=live>Waiting for REST scan</p>
<div class=st id=st></div>
<div class=bar><input type=text id=q placeholder="filter coin / venue..."><label>min gap % <input type=number id=mg value=0 step=0.5 style=width:70px></label><span class=ct id=ct></span></div>
<table><thead><tr><th>#</th><th data-k=coin>Coin</th><th data-k=buy>Buy venue (low)</th><th class=n data-k=buy_px>Buy px</th><th data-k=sell>Sell venue (high)</th><th class=n data-k=sell_px>Sell px</th><th class=n data-k=gap>Gross %</th><th class="n hs" data-k=fees>Fees %</th><th class=n data-k=net>Net %</th><th class="n hs" data-k=venues>Venues</th><th class="n hs" data-k=vol>Min 24h vol</th><th>Max profit</th></tr></thead><tbody id=rows></tbody></table>
<div class=foot id=foot></div></div>
<script>
var D=__DATA__,M=__META__;
function nf(n){if(n==null)return"-";var a=Math.abs(n);if(a>=1)return n.toLocaleString(undefined,{maximumFractionDigits:2});if(a>=.01)return n.toPrecision(4);return n.toPrecision(3)}
"""
