P=r"""th{position:sticky;top:0;background:var(--p2);color:var(--dim);font-weight:600;font-size:11px;text-transform:uppercase;letter-spacing:.5px;cursor:pointer}
th.n,td.n{text-align:right;font-family:var(--m)}tbody tr:hover{background:#151c25}.q{color:var(--dim);font-size:11px}.g{color:var(--acc);font-weight:700}
.tag{font-size:10px;padding:1px 5px;border-radius:4px;border:1px solid var(--ln);color:var(--warn);margin-left:6px}
.foot{color:var(--dim);font-size:11.5px;margin-top:18px;line-height:1.6}
.rk{color:var(--dim);font-family:var(--m);text-align:right;width:34px}tr.trh td{background:#0d131a;cursor:pointer;font-size:12px;padding:9px 10px}tr.trh:hover td{background:#111923}.tg{color:var(--dim);margin-right:4px;font-size:10px}.rng{color:var(--dim);font-size:11px;margin-left:8px}.tc{color:var(--dim);font-size:11px;font-family:var(--m);float:right}
@media(max-width:720px){.st{grid-template-columns:repeat(2,1fr)}.hs{display:none}}
h2{margin:24px 0 8px;font-size:19px}h3{font-size:15px}select{background:var(--p2);border:1px solid var(--ln);color:var(--ink);border-radius:6px;padding:7px}details{margin:18px 0;background:var(--p2);padding:12px;border-radius:8px}summary{cursor:pointer;font-weight:600}#venues{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px;margin-top:14px}#venues small{display:block;color:var(--dim)}#venues a{color:var(--ink)}#wstbl th:first-child,#wstbl td:first-child{position:sticky;left:0;background:var(--p2);z-index:1}#wstbl td{font-variant-numeric:tabular-nums}#wstbl .q{display:block}h2,h3{letter-spacing:-.02em}
</style></head><body><div class=wrap>
<header><div class=logo>A</div><div><h1>Arb Screener</h1><div class=sub>Cross-exchange crypto markets</div></div></header>
<h2>Live market prices</h2>
<div class=bar><label>Market <select id=market></select></label><span id=wsstat class=ct aria-live=polite></span></div>
<div style="overflow:auto"><table id=wstbl><thead id=wshead></thead><tbody id=wsrows></tbody></table></div>
<p class=sub>Each price is labeled as a bid/ask midpoint, last trade, mark, or individual order. Quotes expire after 30 seconds.</p>
<h3>Live spot gaps</h3><p class=sub>Best available buy ask and sell bid on different exchanges for the selected currency. Net uses the modeled trading fees where both rates are known. Transfer costs and taxes are excluded.</p>
<div style="overflow:auto"><table><thead><tr><th>Coin</th><th>Buy</th><th class=n>Ask</th><th>Sell</th><th class=n>Bid</th><th class=n>Gross</th><th class=n>Net</th></tr></thead><tbody id=wsgaps></tbody></table></div>
<details id=venueDirectory><summary>Exchange directory</summary><div id=venues></div></details>
<h2>Market-wide REST scan</h2><p class=sub id=live>Waiting for REST scan</p>
<div class=st id=st></div>
<div class=bar><input type=text id=q placeholder="filter coin / venue..."><label>min gap % <input type=number id=mg value=0 step=0.5 style=width:70px></label><span class=ct id=ct></span></div>
<table><thead><tr><th>#</th><th data-k=coin>Coin</th><th data-k=buy>Buy venue (low)</th><th class=n data-k=buy_px>Buy px</th><th data-k=sell>Sell venue (high)</th><th class=n data-k=sell_px>Sell px</th><th class=n data-k=gap>Gross %</th><th class="n hs" data-k=fees>Fees %</th><th class=n data-k=net>Net %</th><th class="n hs" data-k=venues>Venues</th><th class="n hs" data-k=vol>Min 24h vol</th></tr></thead><tbody id=rows></tbody></table>
<div class=foot id=foot></div></div>
<script>
var D=__DATA__,M=__META__;
function nf(n){if(n==null)return"-";var a=Math.abs(n);if(a>=1)return n.toLocaleString(undefined,{maximumFractionDigits:2});if(a>=.01)return n.toPrecision(4);return n.toPrecision(3)}
"""
