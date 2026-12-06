const markets = [['Routed','INR'],['Spot','USDT'],['Spot','USDC'],['Spot','INR'],['Spot','USD'],['Perpetual','INR'],['Perpetual','USD'],['Perpetual','USDT']];
const menu=document.getElementById('market');
menu.add(new Option('All venues · ₹ combined','combined'));
for(const [type,quote] of markets) menu.add(new Option(type+' · '+quote,type+'|'+quote));
menu.value='combined';
const directory=document.getElementById('venues');
const directoryStatus=new Map();
for(const venue of VENUES){
  const item=document.createElement('div');
  const title=document.createElement(venue.source?'a':'b');
  title.textContent=venue.name;
  if(venue.source){title.href=venue.source;title.target='_blank';title.rel='noopener noreferrer';}
  const entity=document.createElement('small');entity.textContent=venue.entities.join(' / ')||'Original scanner venue';
  const status=document.createElement('small');status.textContent=venue.status;
  directoryStatus.set(venue.name,status);item.append(title,entity,status);directory.append(item);
}
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const format=new Intl.NumberFormat(undefined,{maximumSignificantDigits:8});
const toINR=(px,quote)=>{const u=usdValue(quote),inr=usdValue('INR');return u>0&&inr>0?px*u/inr:null;};

const percent=n=>Number.isFinite(n)?n.toFixed(3)+'%':'—';
function maxProfit(r){
  const inr=v=>{const k=toINR(v,r.start);return k!=null?'₹'+format.format(k):format.format(v)+' '+r.start;};
  if(r.profit!=null) return inr(r.profit)+'<span class=q> on '+format.format(r.size)+' '+r.start+'</span>';
  if(r.indicativeProfit!=null) return '~'+inr(r.indicativeProfit)+'<span class=q> indicative · cap '+format.format(r.capSize)+' '+r.start+'</span>';
  return '—';
}
function renderBest(r){
  const box=el('bestArb'); if(!box) return;
  if(!r){ box.innerHTML='<span class=lbl>&#9654; Best arbitrage right now</span><span class=dim>No positive gap right now.</span>'; return; }
  const b=r.steps.find(x=>x.side==='buy'), s=r.steps.find(x=>x.side==='sell'), ad=r.steps.find(x=>x.ad);
  const m=(v,q)=>{const k=toINR(v,q);return k!=null?'₹'+format.format(k):format.format(v)+' '+q;};
  const p=r.profit!=null?r.profit:r.indicativeProfit;
  const pStr=p==null?'—':(r.profit!=null?'':'~')+(toINR(p,r.start)!=null?'₹'+format.format(toINR(p,r.start)):format.format(p)+' '+r.start);
  const size=r.size!=null?format.format(r.size)+' '+r.start:(r.capSize!=null?'up to '+format.format(r.capSize)+' '+r.start:'—');
  box.innerHTML='<span class=lbl>&#9654; Best arbitrage right now</span>'+
    '<b>'+esc(r.coin)+'</b> &middot; ['+esc(r.kind)+'] &middot; Net <b>'+percent(r.net)+'</b><br>'+
    'BUY '+esc(b.venue)+' @ '+m(b.p.ask,b.p.quote)+' &rarr; SELL '+esc(s.venue)+' @ '+m(s.p.bid,s.p.quote)+(ad?' &middot; P2P '+format.format(ad.ad.rate)+' ₹/USDT':'')+'<br>'+
    'Max profit <b>'+pStr+'</b> &middot; position '+size+' &middot; <span class=dim>'+(r.actionable?'tradable now':esc(r.reasons.join(' · ')||'indicative'))+'</span>';
}
function metrics(r){
  let status=r.reasons.join(' · ') || (r.actionable?'Tradable on entered terms':'Net cash ≤ 0');
  if(r.tds) status+=' · '+r.tds+' withholding'+(r.tds>1?'s':'');
  return '<td>'+percent(r.gross)+'</td><td>'+percent(r.net)+'</td><td>'+
    (r.minVol==null?'—':fmtUSD.format(r.minVol))+'</td><td>'+maxProfit(r)+'</td><td>'+esc(status)+'</td>';
}
function bestCombined(coin,list,now){
  const a=bestSpatial(coin,list,false,settings,now), b=bestSpatial(coin,list,true,settings,now);
  let best=a; if(b && (!best||better(b,best))) best=b;
  return best;
}
function allOpportunities(spot,now){
  const pool=[];
  for(const coin of COINS){
    const list=spot.filter(p=>p.coin===coin);
    const a=bestSpatial(coin,list,false,settings,now);
    const b=bestSpatial(coin,list,true,settings,now);
    if(a&&a.gross>0) pool.push(a);
    if(b&&b.gross>0) pool.push(b);
  }
  for(const r of cycles(spot,settings,now)) if(r.gross>0) pool.push(r);
  pool.sort((x,y)=>(y.net??-1e9)-(x.net??-1e9));
  const seen=new Set(), out=[];
  for(const r of pool){
    const vs=[...new Set(r.steps.filter(s=>s.p).map(s=>s.venue))].sort().join('+');
    const key=r.kind+'|'+r.coin+'|'+vs;
    if(seen.has(key)) continue;
    seen.add(key); out.push(r);
  }
  return out;
}
function oppRow(r){
  const money=(v,q)=>{const k=toINR(v,q);return k!=null?'₹'+format.format(k):format.format(v)+' '+q;};
  const loop=r.kind==='Triangular'||r.kind==='Cross-quote';
  const buy=r.steps.find(s=>s.side==='buy'), sell=r.steps.find(s=>s.side==='sell'), ad=r.steps.find(s=>s.ad);
  const where=loop?esc(r.steps[0].venue):esc(buy.venue)+' &rarr; '+esc(sell.venue);
  const action=loop?esc([r.start,...r.steps.map(s=>s.to)].join(' → '))
    :'Buy '+money(buy.p.ask,buy.p.quote)+' &rarr; Sell '+money(sell.p.bid,sell.p.quote)+(ad?' · P2P '+format.format(ad.ad.rate)+' ₹/USDT':'');
  const prof=r.profit!=null?r.profit:r.indicativeProfit;
  const profStr=prof==null?'—':(r.profit!=null?'':'~')+money(prof,r.start);
  const capStr=r.capSize!=null?money(r.capSize,r.start):'—';
  const note=r.actionable?'tradable now':esc(r.reasons[0]||'indicative');
  return '<tr><td>'+esc(r.kind)+'</td><td>'+esc(r.coin)+'</td><td>'+where+'</td>'+
    '<td class="n'+(r.net>0?' g':'')+'">'+percent(r.net)+'</td><td class=n>'+percent(r.gross)+'</td>'+
    '<td>'+action+'<span class=q>'+note+'</span></td>'+
    '<td class=n>'+profStr+'</td><td class=n>'+capStr+'</td></tr>';
}
function render(){
  const now=Date.now();
  for(const [key,v] of prices) if(now-v.time>limit) prices.delete(key);
  const values=[...prices.values()];
  const spotBooks=values.filter(v=>v.type==='Spot');
  const selected=spotBooks.filter(p=>coinSet.has(p.coin));
  const venues=[...new Set(selected.map(v=>v.name))].sort();
  el('wsstat').textContent=venues.length+' venues · '+new Set(values.map(v=>v.name)).size+' streaming';
  el('venueDirectory').firstElementChild.textContent='Exchange directory · '+VENUES.filter(v=>v.entities.length).length+' requested names';
  for(const v of VENUES){
    const count=new Set(values.filter(p=>p.name===v.name&&coinSet.has(p.coin)).map(p=>p.coin)).size;
    directoryStatus.get(v.name).textContent=connections.has(v.name)?v.status+' · '+(count?count+'/'+COINS.length+' coins live':connections.get(v.name)):v.status;
  }
  showAds();
  const opps=allOpportunities(spotBooks,now);
  renderBest(opps[0]&&opps[0].net>0?opps[0]:null);
  el('oppHint').textContent='All pure-arb types pooled (spatial, INR routed, triangular, cross-quote), de-duped, best net first. Net = after fees, 0.5% slippage per leg, 1% TDS on INR sells, and the live P2P rate. "Capital req." is the ₹ you deploy on the shown size; pre-funding both sides is roughly double.';
  el('oppRows').innerHTML=opps.map(oppRow).join('')||'<tr><td colspan=8>No positive price gap on any live venue right now.</td></tr>';
  el('wshead').innerHTML='<tr><th>Coin</th>'+venues.map(v=>'<th class=n>'+esc(v)+'</th>').join('')+'</tr>';
  const matrix=[];
  for(const coin of COINS){
    const list=selected.filter(p=>p.coin===coin);
    const route=bestCombined(coin,list,now);
    const buy=route?.steps.find(s=>s.side==='buy'), sell=route?.steps.find(s=>s.side==='sell');
    const cells=venues.map(v=>{
      const p=(buy&&buy.p&&buy.p.name===v)?buy.p:(sell&&sell.p&&sell.p.name===v)?sell.p:list.find(x=>x.name===v);
      if(!p) return '<td class=n>—</td>';
      const role=route?.gross>0 && (p===buy?.p?'buy':p===sell?.p?'sell':'');
      const px=role==='buy'?p.ask:role==='sell'?p.bid:p.price;
      const badge=role==='buy'?'buy ask':role==='sell'?'sell bid':p.label;
      const style=role?(route.actionable?' fill':' edge'):'';
      const inr=toINR(px,p.quote);
      const shown=inr!=null?'₹'+format.format(inr):format.format(px);
      const age=Math.max(0,Math.floor((now-p.time)/1000));
      const sub=(inr!=null?esc(p.quote+' '+format.format(px))+' · ':'')+badge+' · '+age+'s';
      return '<td class="n'+style+'" title="'+esc(p.quote+' '+format.format(px))+'">'+shown+'<span class=q>'+sub+'</span></td>';
    });
    matrix.push('<tr><td>'+coin+'</td>'+cells.join('')+'</tr>');
  }
  el('wsrows').innerHTML=matrix.join('');
}
menu.addEventListener('change',render);
startFeeds(render,()=>{clearInterval(volumeTimer);clearInterval(offerTimer);});
