// All caps and profits are in the starting asset. A step consumes input and
// produces output. This also handles inverted markets without inverting a bid.
const SLIP = 0.005;
const TDS = 0.01;
const LIQUIDITY_USD = 10000;
const P2P_TTL = 60000;
const DIRECT = new Set('ArthBit|Bitbse|BitDelta|BuyUcoin|Carret|Coinbase|CoinDCX|CoinSwitch|CoinSwitchX|Flitpay|Giottus|Inocyx|KoinBX|Mudrex|SunCrypto|Unocoin|WazirX|ZebPay'.split('|'));
const OFFSHORE = new Set(['Binance','Bybit','KuCoin']);
const STABLE = new Set(['USDT','USDC','FDUSD','DAI','TUSD']);
const rates = {Binance:.001,Bybit:.001,KuCoin:.001,OKX:.001,'Gate.io':.001,MEXC:.0005,'Crypto.com':.00075,WazirX:.002};
function commission(p, settings) {
  const override=settings.fees[p.name];
  if (Number.isFinite(override)) return override;
  if(p.name==='CoinDCX') return (p.quote==='INR'?.005:.0017)*1.18;
  return rates[p.name];
}
function conversion(p,side,settings,cycle=false) {
  const buy=side==='buy', raw=buy?1/p.ask:p.bid;
  const fee=commission(p,settings);
  const from=buy?p.quote:p.coin, to=buy?p.coin:p.quote;
  const withheld=!buy && ((p.quote==='INR' && DIRECT.has(p.name)) ||
    (p.quote==='USDT' && settings.extraTds.has(p.name))) ? TDS : 0;
  // Cycles charge each fee on output, reproducing (1-f)^3 before slippage.
  const factor=cycle || !buy ? 1-fee-withheld-SLIP : 1/(1+fee+SLIP);
  const depth=buy?p.askQty:p.bidQty;
  const capacity=buy ? depth/(cycle?raw:raw*factor) : depth;
  return {venue:p.name,from,to,side,raw,net:raw*factor,cap:capacity,p,time:p.time,withheld};
}
function adStep(side,venue,s,now) {
  const ad=s.ads[side];
  if(!ad || ad.venue!==venue || !(ad.rate>0) || !(ad.time>0) || ad.time>now+1000 || now-ad.time>P2P_TTL) return null;
  const sell=side==='sell',raw=sell?ad.rate:1/ad.rate;
  const maxINR=Math.min(ad.max,s.p2pLimit??Infinity);
  // An entered offer is an all-in unit price. Its premium is already in raw.
  return {venue,from:sell?'USDT':'INR',to:sell?'INR':'USDT',side:'p2p',raw,
    net:raw*(sell?1-TDS:1),withheld:sell?TDS:0,ad,
    cap:sell?maxINR/ad.rate:maxINR,min:sell?ad.min/ad.rate:ad.min};
}
function evaluate(kind,coin,steps,s,now) {
  const start=steps[0].from;
  const reasons=new Set();
  const books=steps.filter(x=>x.p);
  const times=books.map(x=>x.time);
  if(times.some(t=>!Number.isFinite(t)||t>now+1000||now-t>30000) || Math.max(...times)-Math.min(...times)>5000)
    reasons.add('quotes out of sync');
  let gross=1,net=1,size=Infinity,cap=Infinity,minSize=0,minVol=Infinity;
  for(const step of steps){
    const before=net;
    if(step.p){
      const p=step.p;
      if(!DIRECT.has(p.name)&&!OFFSHORE.has(p.name)) reasons.add('Indian account route unverified');
      const vol=s.volume(p);
      minVol=Math.min(minVol,vol??NaN);
      if(!(vol>=LIQUIDITY_USD)) reasons.add(vol==null?'24h volume unavailable':'low 24h volume');
      const usd=s.usd(step.from);
      if(!(usd>0)) reasons.add('USD valuation unavailable');
      else if(vol>0){ size=Math.min(size,vol/usd/before); cap=Math.min(cap,vol/usd/before); }
      if(!(step.cap>0)) reasons.add('book size unavailable');
    } else {
      if(!step.ad.firm) reasons.add('P2P offer unconfirmed');
      if(!(step.ad.max>0) || !(step.ad.min>=0) || step.ad.max<step.ad.min) reasons.add('P2P limits unavailable');
      if(!(step.cap>0)) reasons.add('P2P capacity unavailable');
      minSize=Math.max(minSize,step.min/before);
    }
    const balance=s.balances[step.venue+'|'+step.from];
    if(!(balance>0)) reasons.add(kind==='Triangular'||kind==='Cross-quote'?'pre-fund each leg':'needs transfer / pre-funding');
    if(step.cap>0){ size=Math.min(size,step.cap/before); cap=Math.min(cap,step.cap/before); }
    if(balance>0) size=Math.min(size,balance/before);
    if(!Number.isFinite(step.net)) reasons.add('fee unknown');
    gross*=step.raw; net*=step.net;
  }
  const startingUSD=s.usd(start);
  if(minVol>0 && startingUSD>0){ size=Math.min(size,minVol/startingUSD); cap=Math.min(cap,minVol/startingUSD); }
  if(size<minSize) reasons.add('below P2P minimum');
  if(!s.ready) reasons.add('order limits / fees unconfirmed');
  const available=Number.isFinite(size)&&size>0&&reasons.size===0;
  return {kind,coin,steps,start,gross:(gross-1)*100,net:Number.isFinite(net)?(net-1)*100:null,
    minVol:Number.isFinite(minVol)?minVol:null,size:available?size:null,
    capSize:Number.isFinite(cap)&&cap>0?cap:null,
    indicativeProfit:(Number.isFinite(net)&&net>1&&Number.isFinite(cap)&&cap>0)?(net-1)*cap:null,
    profit:available&&net>1?(net-1)*size:null,actionable:available&&net>1,reasons:[...reasons],
    tds:steps.filter(x=>x.withheld).length};
}
function better(candidate,best) {
  if(!best) return true;
  if(candidate.actionable!==best.actionable) return candidate.actionable;
  if((candidate.gross>0)!==(best.gross>0)) return candidate.gross>0;
  const a=candidate.net??-Infinity,b=best.net??-Infinity;
  if(a!==b) return a>b;
  return candidate.gross>best.gross;
}
function bestSpatial(coin,list,mixed,s,now) {
  let best=null;
  for(const buy of list) for(const sell of list){
    if(buy.name===sell.name || !buy.ask || !sell.bid) continue;
    const a=conversion(buy,'buy',s),b=conversion(sell,'sell',s);
    let steps=[a,b],kind='Spatial';
    if(mixed){
      kind='INR routed';
      if(buy.quote==='INR' && sell.quote==='USDT' && DIRECT.has(buy.name) && OFFSHORE.has(sell.name)){
        const ad=adStep('sell',sell.name,s,now);if(!ad) continue;
        steps.push(ad);
      }else if(buy.quote==='USDT' && sell.quote==='INR' && OFFSHORE.has(buy.name) && DIRECT.has(sell.name)){
        const ad=adStep('buy',buy.name,s,now);if(!ad) continue;
        steps.unshift(ad);
      }else continue;
    }else if(buy.quote!==sell.quote) continue;
    if(buy.quote==='USDT' && sell.quote==='USDT' && [buy.name,sell.name].includes('CoinDCX') && [buy.name,sell.name].includes('Binance')) continue;
    const row=evaluate(kind,coin,steps,s,now);
    if(better(row,best)) best=row;
  }
  return best;
}
function cycles(books,s,now){
  const byVenue=new Map(), rows=[];
  for(const p of books){
    if(!p.ask||!p.bid) continue;
    if(!byVenue.has(p.name)) byVenue.set(p.name,new Map());
    const graph=byVenue.get(p.name);
    for(const side of ['buy','sell']){
      const leg=conversion(p,side,s,true);
      if(!graph.has(leg.from)) graph.set(leg.from,[]);
      graph.get(leg.from).push(leg);
    }
  }
  for(const graph of byVenue.values()){
    const seen=new Set();
    for(const [start,first] of graph) for(const a of first)
      for(const b of graph.get(a.to)||[]){
        if(b.to===start) continue;
        for(const c of graph.get(b.to)||[]){
          if(c.to!==start) continue;
          let path=[a,b,c];
          const key=path.map(x=>x.from+'>'+x.to+'@'+x.p.coin+'/'+x.p.quote).sort().join('|');
          if(seen.has(key)) continue;
          seen.add(key);
          const preferred=['INR','USDT','USDC','USD','BTC','ETH'].find(x=>path.some(v=>v.from===x))||start;
          const i=path.findIndex(x=>x.from===preferred);
          path=path.slice(i).concat(path.slice(0,i));
          const assets=path.map(l=>l.from);
          const stableCount=assets.filter(x=>STABLE.has(x)).length;
          const kind=stableCount===2?'Cross-quote':'Triangular';
          rows.push(evaluate(kind,assets.find(x=>!STABLE.has(x))||start,path,s,now));
        }
      }
  }
  return rows;
}
