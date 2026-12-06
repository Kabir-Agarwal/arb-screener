const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const ctx=vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../market/arbitrage.js'),'utf8'),ctx);
const now=1700000000000;
const quote=(name,coin,currency,bid,ask,qty=10)=>({name,coin,quote:currency,bid,ask,bidQty:qty,askQty:qty,time:now});
function settings(){
  return {fees:{Binance:.001,CoinDCX:.002,KuCoin:.003},ready:true,volume:()=>20000,usd:()=>1,
    balances:new Proxy({}, {get:()=>1000000}),extraTds:new Set(),ads:{}};
}
function almost(a,b){assert.ok(Math.abs(a-b)<1e-7,`${a} differs from ${b}`);}
test('spatial uses the effective ask, bid, two slippages, and where applicable INR withholding',()=>{
  const a=quote('CoinDCX','BTC','INR',99,100,2), b=quote('WazirX','BTC','INR',110,111,5),s=settings();
  const r=ctx.bestSpatial('BTC',[a,b],false,s,now);
  almost(r.net,(110*(1-.002-.01-.005)/(100*(1+.002+.005))-1)*100);
  almost(r.size,201.4);almost(r.profit,r.net/100*r.size);assert.equal(r.tds,1);
  assert.equal(r.actionable,true);
  s.balances={};assert.equal(ctx.bestSpatial('BTC',[a,b],false,s,now).actionable,false);
});
test('inverted and forward cycles, three fees, three slippages and separate stable cross-quote path',()=>{
  const s=settings();
  const paths=ctx.cycles([quote('Binance','BTC','USDT',99,100),quote('Binance','ETH','BTC',.49,.5),
    quote('Binance','ETH','USDT',53,54)],s,now);
  assert.equal(paths.length,2);
  const r=paths.find(x=>x.gross>0);
  assert.equal(r.kind,'Triangular');almost(r.gross,6);almost(r.net,(53/50*(1-.001-.005)**3-1)*100);
  const cross=ctx.cycles([quote('Binance','BTC','USDT',99,100),quote('Binance','BTC','USDC',110,111),
    quote('Binance','USDC','USDT',.98,.99)],s,now);
  assert.equal(cross.length,2);const best=cross.find(x=>x.gross>0);assert.equal(best.kind,'Cross-quote');
  almost(best.net,(110*.98/100*(1-.001-.005)**3-1)*100);
});
test('directional P2P quotes, ad limits, pre-funded inventory, multiple actual withholdings',()=>{
  const s=settings(),a=quote('CoinDCX','ETH','INR',999,1000), b=quote('Binance','ETH','USDT',11,11.2);
  assert.equal(ctx.bestSpatial('ETH',[a,b],true,s,now),null);
  s.ads.sell={venue:'Binance',rate:105,time:now,min:100,max:5000,firm:true};
  let r=ctx.bestSpatial('ETH',[a,b],true,s,now);
  almost(r.net,(11*(1-.001-.005)*105*.99/(1000*(1+.002+.005))-1)*100);
  assert.equal(r.tds,1);assert.ok(r.actionable);almost(r.size*(1+r.net/100),5000*.99);
  s.extraTds.add('Binance');r=ctx.bestSpatial('ETH',[a,b],true,s,now);
  assert.equal(r.tds,2);almost(r.net,(11*(1-.001-.005-.01)*105*.99/(1000*1.007)-1)*100);
  s.ads.sell.firm=false;assert.equal(ctx.bestSpatial('ETH',[a,b],true,s,now).actionable,false);
  s.ads.sell.time-=60001;assert.equal(ctx.bestSpatial('ETH',[a,b],true,s,now),null);
  s.ads.buy={venue:'Binance',rate:100,time:now,min:50,max:600,firm:true};
  r=ctx.bestSpatial('ETH',[a,b],true,s,now);
  almost(r.net,(999*(1-.002-.005-.01)/(100*11.2*1.006)-1)*100);assert.equal(r.tds,1);
  s.ads.buy.venue='KuCoin';assert.equal(ctx.bestSpatial('ETH',[a,b],true,s,now),null);
});
test('no tradable signal with missing size, invalid balance, weak volume, unknown fee or stale books',()=>{
  const a=quote('Binance','BTC','USDT',99,100),b=quote('KuCoin','BTC','USDT',110,111);
  for(const condition of ['volume','missing depth','funds','stale','unknown fee','volume cap']){
    const s=settings(),x={...a},y={...b};
    if(condition==='volume') s.volume=()=>null;
    if(condition==='missing depth') x.askQty=NaN;
    if(condition==='funds') s.balances={};
    if(condition==='stale') y.time-=9000;
    if(condition==='unknown fee'){y.name='BuyUcoin';delete s.fees.BuyUcoin;}
    if(condition==='volume cap'){s.volume=()=>12000;s.usd=()=>1000;}
    const r=ctx.bestSpatial('BTC',[x,y],false,s,now);
    if(condition==='volume cap'){assert.ok(r.size<=12);continue;}
    assert.equal(r.actionable,false);assert.equal(r.profit,null);
  }
});
