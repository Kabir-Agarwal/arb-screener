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
const MARKET_BLOCK=new Set(['quotes out of sync','low 24h volume','24h volume unavailable','book size unavailable','USD valuation unavailable','P2P capacity unavailable','P2P limits unavailable','below P2P minimum','Indian account route unverified','fee unknown']);
const tradableNow=r=>!!(r&&r.net>0&&r.capSize!=null&&r.capSize>0&&!r.reasons.some(x=>MARKET_BLOCK.has(x)));
const rupee=k=>'₹'+(Math.abs(k)>=1?Number(k).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2}):Number(k).toPrecision(3));
const profR=(v,q)=>{const k=toINR(v,q);return k!=null?rupee(k):format.format(v)+' '+q;};
const PKEY='arbPaper_v1';
const loadPaper=()=>{try{return JSON.parse(localStorage.getItem(PKEY))||null}catch(e){return null}};
const savePaper=p=>{try{localStorage.setItem(PKEY,JSON.stringify(p))}catch(e){}};
let paper=loadPaper()||{start:100000,pnl:0,trades:0,last:0,tiers:{riskless:0}};
function bookPaper(best){
  if(!best) return;
  const now=Date.now();
  if(now-(paper.last||0)<60000) return;
  const prof=toINR(best.profit!=null?best.profit:best.indicativeProfit,best.start);
  if(!(prof>0)) return;
  paper.pnl+=prof; paper.trades++; paper.last=now;
  paper.tiers=paper.tiers||{}; paper.tiers.riskless=(paper.tiers.riskless||0)+prof;
  savePaper(paper);
}
function renderPaper(){
  const box=el('paper'); if(!box) return;
  const cur=paper.start+paper.pnl;
  box.innerHTML='<span class=tl>Paper P&amp;L &middot; riskless arb</span>'+
    '<div class=prow>Capital now <b>'+rupee(cur)+'</b> <span class=psub>(start '+rupee(paper.start)+' + P&amp;L '+rupee(paper.pnl)+')</span></div>'+
    '<div class=psub>'+paper.trades+' paper trades &middot; start <input id=pstart type=number value="'+paper.start+'" style="width:96px"> &middot; <button id=preset type=button>reset</button></div>'+
    '<div class=psub>Sim: books the single best live tradable trade once a minute, only while this page is open. Optimistic, paper only &mdash; not real fills.</div>';
  const si=el('pstart'); if(si) si.onchange=()=>{paper.start=Number(si.value)||0;savePaper(paper);renderPaper();};
  const rb=el('preset'); if(rb) rb.onclick=()=>{paper={start:paper.start,pnl:0,trades:0,last:0,tiers:{riskless:0}};savePaper(paper);renderPaper();};
}

const percent=n=>Number.isFinite(n)?n.toFixed(3)+'%':'—';
function maxProfit(r){
  const inr=v=>{const k=toINR(v,r.start);return k!=null?rupee(k):format.format(v)+' '+r.start;};
  if(r.profit!=null) return inr(r.profit)+'<span class=q> on '+format.format(r.size)+' '+r.start+'</span>';
  if(r.indicativeProfit!=null) return '~'+inr(r.indicativeProfit)+'<span class=q> indicative · cap '+format.format(r.capSize)+' '+r.start+'</span>';
  return '—';
}
function renderBest(r){
  const box=el('bestArb'); if(!box) return;
  if(!r){ box.className='best'; box.innerHTML='<span class=lbl>&#9654; Best arbitrage right now</span><span class=dim>No positive gap right now.</span>'; return; }
  const green=tradableNow(r); box.className=green?'best live':'best';
  const loop=r.kind==='Triangular'||r.kind==='Cross-quote';
  const b=r.steps.find(x=>x.side==='buy'), s=r.steps.find(x=>x.side==='sell'), ad=r.steps.find(x=>x.ad);
  const m=(v,q)=>{const k=toINR(v,q);return k!=null?'₹'+format.format(k):format.format(v)+' '+q;};
  const p=r.profit!=null?r.profit:r.indicativeProfit;
  const pStr=p==null?'—':(r.profit!=null?'':'~')+profR(p,r.start);
  const size=r.size!=null?format.format(r.size)+' '+r.start:(r.capSize!=null?'up to '+format.format(r.capSize)+' '+r.start:'—');
  const line=(loop||!b||!s||!b.p||!s.p)?esc(r.steps[0].venue)+' loop: '+esc([r.start,...r.steps.map(x=>x.to)].join(' → ')):'BUY '+esc(b.venue)+' @ '+m(b.p.ask,b.p.quote)+' &rarr; SELL '+esc(s.venue)+' @ '+m(s.p.bid,s.p.quote)+(ad?' &middot; P2P '+format.format(ad.ad.rate)+' ₹/USDT':'');
  box.innerHTML='<span class=lbl>&#9654; Best arbitrage right now'+(green?' <span class=badge>&#10003; TRADABLE NOW</span>':'')+'</span>'+
    '<b>'+esc(r.coin)+'</b> &middot; ['+esc(r.kind)+'] &middot; Net <b>'+percent(r.net)+'</b><br>'+line+'<br>'+
    'Max profit <b>'+pStr+'</b> &middot; position '+size+' &middot; <span class=dim>'+(green?'confirm P2P offer + pre-fund to lock it':esc(r.reasons.join(' · ')||'indicative'))+'</span>';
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
  const seen=new Map(), out=[];
  for(const r of pool){
    const loop=r.kind==='Triangular'||r.kind==='Cross-quote';
    const vs=[...new Set(r.steps.filter(s=>s.p).map(s=>s.venue))].sort().join('+');
    const key=loop?(r.kind+'|'+r.coin+'|'+vs):(r.kind+'|'+vs);
    const prev=seen.get(key);
    if(prev){ prev._more=(prev._more||0)+1; continue; }
    seen.set(key,r); out.push(r);
  }
  return out;
}
function oppRow(r,rank){
  const money=(v,q)=>{const k=toINR(v,q);return k!=null?'₹'+format.format(k):format.format(v)+' '+q;};
  const loop=r.kind==='Triangular'||r.kind==='Cross-quote';
  const buy=r.steps.find(s=>s.side==='buy'), sell=r.steps.find(s=>s.side==='sell'), ad=r.steps.find(s=>s.ad);
  const where=loop?esc(r.steps[0].venue):esc(buy.venue)+' &rarr; '+esc(sell.venue);
  const action=loop?esc([r.start,...r.steps.map(s=>s.to)].join(' → '))
    :'Buy '+money(buy.p.ask,buy.p.quote)+' &rarr; Sell '+money(sell.p.bid,sell.p.quote)+(ad?' · P2P '+format.format(ad.ad.rate)+' ₹/USDT':'');
  const prof=r.profit!=null?r.profit:r.indicativeProfit;
  const profStr=prof==null?'—':(r.profit!=null?'':'~')+profR(prof,r.start);
  const capStr=r.capSize!=null?profR(r.capSize,r.start):'—';
  const green=tradableNow(r);
  const cls=green?' class=gm':(r.net>0?'':' class=dm');
  const badge=green?' <span class=badge>&#10003; TRADABLE</span>':'';
  const note=green?'live net &gt; 0 · confirm P2P offer + pre-fund to lock it':esc(r.reasons[0]||'');
  return '<tr'+cls+'><td class=rk>'+rank+'</td><td><b>'+esc(r.coin)+'</b>'+(r._more?' <span class=q>+'+r._more+' more coins, same route</span>':'')+'</td><td>'+esc(r.kind)+'</td>'+
    '<td class="n'+(r.net>0?' g':'')+'">'+percent(r.net)+badge+'</td>'+
    '<td class=n>'+profStr+'</td><td class=n>'+capStr+'</td>'+
    '<td class=n>'+percent(r.gross)+'</td><td>'+where+'</td>'+
    '<td>'+action+'<span class=q>'+note+'</span></td></tr>';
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
  el('oppRows').innerHTML=opps.map((r,i)=>oppRow(r,i+1)).join('')||'<tr><td colspan=9>No positive price gap on any live venue right now.</td></tr>';
  const live=opps.filter(tradableNow);
  const val=r=>toINR(r.profit!=null?r.profit:r.indicativeProfit,r.start)||0;
  const capv=r=>toINR(r.capSize,r.start)||0;
  const usesP2P=r=>r.steps.some(s=>s.ad);
  const p2pLive=live.filter(usesP2P).sort((a,b)=>val(b)-val(a));
  const indep=live.filter(r=>!usesP2P(r));
  const bestP2P=p2pLive[0];
  const totProf=(bestP2P?val(bestP2P):0)+indep.reduce((a,r)=>a+val(r),0);
  const totCap=(bestP2P?capv(bestP2P):0)+indep.reduce((a,r)=>a+capv(r),0);
  if(el('totProfit')) el('totProfit').innerHTML=live.length
    ?'<span class=tl>&#9650; Total max profit right now</span><b>'+rupee(totProf)+'</b><span class=tc2>deploy '+rupee(totCap)+' &middot; '+live.length+' live trade'+(live.length>1?'s':'')+(p2pLive.length>1?' &middot; same P2P offer, so only the best 1 of '+p2pLive.length+' counts':'')+'</span>'
    :'<span class=tl>&#9650; Total max profit right now</span><b>&#8377;0</b><span class=tc2>nothing tradable this second</span>';
  bookPaper(live.slice().sort((a,b)=>val(b)-val(a))[0]);
  renderPaper();
  el('wshead').innerHTML='<tr><th class=rk>#</th><th>Coin</th>'+venues.map(v=>'<th class=n>'+esc(v)+'</th>').join('')+'</tr>';
  const matrix=[];
  COINS.forEach((coin,i)=>{
    const list=selected.filter(p=>p.coin===coin);
    const route=bestCombined(coin,list,now);
    const buyV=(route&&route.gross>0&&route.steps.find(s=>s.side==='buy')||{}).venue;
    const sellV=(route&&route.gross>0&&route.steps.find(s=>s.side==='sell')||{}).venue;
    const cells=venues.map(v=>{
      const p=list.find(x=>x.name===v);
      if(!p) return '<td class=n>—</td>';
      const px=p.price??p.ask??p.bid;
      const inr=toINR(px,p.quote);
      const shown=inr!=null?'₹'+format.format(inr):format.format(px);
      const tag=v===buyV?'<span class=mk>BUY</span>':v===sellV?'<span class=mk>SELL</span>':'';
      const cls=v===buyV?'n buyc':v===sellV?'n sellc':'n';
      const age=Math.max(0,Math.floor((now-p.time)/1000));
      return '<td class="'+cls+'" title="'+esc(p.quote+' '+format.format(px))+'">'+shown+tag+'<span class=q>'+esc(p.quote)+' · '+age+'s</span></td>';
    });
    matrix.push('<tr><td class=rk>'+(i+1)+'</td><td><b>'+coin+'</b></td>'+cells.join('')+'</tr>');
  });
  el('wsrows').innerHTML=matrix.join('');
}
menu.addEventListener('change',render);
startFeeds(render,()=>{clearInterval(volumeTimer);clearInterval(offerTimer);});
