// Normalize only through observed spot markets. USD and stablecoins may diverge.
function monitorRate(quote, records, now, ttl) {
  if(quote==='USDT') return 1;
  const references={
    INR:[['CoinDCX','USDT','INR',true],['WazirX','USDT','INR',true]],
    USD:[['Coinbase','USDT','USD',true]],
    USDC:[['Binance','USDC','USDT',false],['KuCoin','USDC','USDT',false]]
  };
  for(const [venue,base,currency,invert] of references[quote]||[]){
    const r=records.get([venue,'Spot',currency,base].join('|'));
    if(r?.price>0 && now-r.time<=ttl && r.time<=now+1000)
      return invert?1/r.price:r.price;
  }
  return null;
}
function sameFeed(a,b) {
  if(a.name===b.name) return true;
  if(a.quote!==b.quote) return false;
  const binanceRouted=['Binance','CoinDCX','Inocyx'];
  if(a.quote==='USDT' && binanceRouted.includes(a.name) && binanceRouted.includes(b.name)) return true;
  return a.quote==='INR' && [a.name,b.name].includes('Inocyx') && [a.name,b.name].includes('CoinSwitchX');
}
function widestGap(quotes, sideMode) {
  let best=null;
  for(const low of quotes){
    if(!low.rankable) continue;
    const lo=sideMode?low.ask:low.price;
    if(!(lo>0)) continue;
    for(const high of quotes){
      if(!high.rankable || sameFeed(low,high)) continue;
      const hi=sideMode?high.bid:high.price;
      if(!(hi>lo)) continue;
      const gap=(hi/lo-1)*100;
      if(!best || gap>best.gap) best={low,high,lo,hi,gap,difference:hi-lo};
    }
  }
  return best;
}
