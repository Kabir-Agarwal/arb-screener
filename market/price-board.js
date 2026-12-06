const element=id=>document.getElementById(id);
const money=new Intl.NumberFormat(undefined,{maximumSignificantDigits:8});
const safe=text=>String(text).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let rest={prices:[],status:{}}, polling=false;
async function pollTickers(){
  if(polling) return;
  polling=true;
  try{
    const response=await fetch('?prices=1',{cache:'no-store',signal:AbortSignal.timeout(12000)});
    if(response.ok) rest=await response.json();
  }catch{/* The age limit also applies during a network outage. */}
  finally{polling=false;}
}
const directory=new Map();
for(const venue of VENUES){
  const row=document.createElement('div');
  const title=document.createElement(venue.source?'a':'strong');
  title.textContent=venue.name;
  if(venue.source){title.href=venue.source;title.rel='noopener noreferrer';title.target='_blank';}
  const description=document.createElement('span');
  description.className='q';row.append(title,description);element('directory').append(row);
  directory.set(venue.name,{row,description});
}
function quoteRecords(now,names){
  const book=new Map();
  for(const r of rest.prices){
    if(!names.has(r.name)||now-r.observed>limit||r.observed>now+1000) continue;
    book.set([r.name,'Spot',r.quote,r.coin].join('|'),{...r,type:'Spot',label:'last',transport:'REST'});
  }
  for(const [key,p] of prices){
    if(now-p.time>limit){prices.delete(key);continue;}
    if(names.has(p.name)&&coinSet.has(p.coin)) book.set(key,{...p,transport:'WS'});
  }
  const records=[...book.values()];
  const shared=[];
  for(const p of records){
    let name;
    if(p.name==='CoinSwitchX' && p.type==='Spot' && p.quote==='INR') name='CoinSwitch';
    if(p.name==='Pi42' && p.type==='Perpetual' && p.coin==='BTC' && p.quote==='INR') name='PLATINX';
    if(name && names.has(name)) shared.push({...p,name,via:p.name});
  }
  return records.concat(shared);
}
function displayQuote(p,factor,now){
  const time=p.time;
  return {...p,native:p.price,price:factor===null?null:p.price*factor,
    bid:p.bid&&factor?p.bid*factor:null,ask:p.ask&&factor?p.ask*factor:null,
    factor,rankable:!p.via && factor>0 && p.label!=='order' && time>0 && now-time<=limit && time<=now+1000};
}
function renderBoard(){
  const now=Date.now(), market=element('market').value;
  const normalized=market==='all'||market==='perp';
  const product=market==='perp'?'Perpetual':'Spot';
  const unit=normalized?'USDT':market;
  const sideMode=element('method').value==='book';
  const venues=VENUES.filter(v=>v.entities.length||element('extras').checked);
  const names=new Set(venues.map(v=>v.name));
  const records=quoteRecords(now,names);
  const visible=records.filter(p=>p.type===product && (normalized?['INR','USD','USDT','USDC'].includes(p.quote):p.quote===market));
  const fx=new Map(['INR','USD','USDT','USDC'].map(q=>[q,normalized?monitorRate(q,prices,now,limit):1]));
  const byCoin=new Map(COINS.map(c=>[c,[]]));
  for(const p of visible) byCoin.get(p.coin)?.push(displayQuote(p,fx.get(p.quote),now));
  const active=new Set(visible.map(p=>p.name));
  // Keep populated columns within reach and retain a column for every listed name.
  venues.sort((a,b)=>Number(active.has(b.name))-Number(active.has(a.name))||a.name.localeCompare(b.name));
  const independent=new Set(visible.filter(p=>!p.via).map(p=>p.name)).size;
  element('coverage').textContent=active.size+' / '+venues.length+' venues displaying prices · '+independent+' independent in this market';
  element('matrixUnit').textContent=normalized?'USDT equivalent · native price in tooltip':unit+' per coin';
  element('basis').textContent=(sideMode?'Gross quote gap from one venue’s ask to another’s bid. ':'Gross difference between published prices (midpoint or last). ')+
    (normalized?'INR, USD and USDC prices use fresh spot conversion rates. ':'Prices share the same quote currency. ')+
    'Quotes expire after 30s. Fees and trade size are excluded.';
  element('directoryTitle').textContent='Exchange coverage · '+venues.length+' venues';
  for(const v of VENUES){
    const {row,description}=directory.get(v.name);
    row.hidden=!names.has(v.name);
    const points=records.filter(r=>r.name===v.name);
    const via=[...new Set(points.map(r=>r.via?'via '+r.via:r.transport))].join(' / ');
    description.textContent=points.length?new Set(points.map(r=>r.coin)).size+' coins · '+via:
      rest.status[v.name]||connections.get(v.name)||v.status;
  }
  const coinRows=COINS.map(coin=>{
    const list=byCoin.get(coin);
    return {coin,list,best:widestGap(list,sideMode)};
  }).sort((a,b)=>(b.best?.gap??-1)-(a.best?.gap??-1));
  const leaders=coinRows.filter(r=>r.best).map(({coin,best:r})=>
    '<tr><th>'+coin+'</th><td>'+safe(r.low.name)+'</td><td class=n>'+money.format(r.lo)+'</td><td>'+safe(r.high.name)+'</td><td class=n>'+money.format(r.hi)+'</td><td class=n>'+money.format(r.difference)+' '+unit+'</td><td class="n gap">'+r.gap.toFixed(3)+'%</td></tr>');
  document.querySelector('#leaders tbody').innerHTML=leaders.join('')||'<tr><td colspan=7>Waiting for a positive gap between two comparable quotes.</td></tr>';
  document.querySelector('#matrix thead').innerHTML='<tr><th class=frozen>Coin</th>'+venues.map(v=>'<th title="'+safe(v.status)+'">'+safe(v.name)+'</th>').join('')+'</tr>';
  document.querySelector('#matrix tbody').innerHTML=coinRows.map(({coin,list,best})=>{
    const cells=venues.map(v=>{
      const matched=best?.low.name===v.name?'low':best?.high.name===v.name?'high':'';
      const p=matched?best[matched]:list.filter(p=>p.name===v.name).sort((a,b)=>Number(b.rankable)-Number(a.rankable)||Number(b.quote==='USDT')-Number(a.quote==='USDT')||a.quote.localeCompare(b.quote))[0];
      if(!p) return '<td class=n title="'+safe(v.status)+'">—</td>';
      const num=matched?(matched==='low'?best.lo:best.hi):p.price;
      const label=matched&&sideMode?(matched==='low'?'ask':'bid'):p.label;
      const native=matched&&sideMode?num/p.factor:p.native;
      const tooltip=money.format(native)+' '+p.quote+' · '+p.transport+(p.rankable?'':' · excluded from ranking');
      return '<td class="n '+matched+'" title="'+safe(tooltip)+'">'+(num==null?money.format(native)+' '+p.quote:money.format(num))+'<span class=q>'+p.quote+' '+label+' · '+(p.via?'via '+safe(p.via):p.factor===null?'FX unavailable':!p.rankable?'display only':p.transport)+'</span></td>';
    });
    return '<tr><th class=frozen>'+coin+'</th>'+cells.join('')+'</tr>';
  }).join('');
}
for(const id of ['market','method','extras']) element(id).onchange=renderBoard;
pollTickers();
const tickerTimer=setInterval(pollTickers,9000);
startFeeds(renderBoard,()=>clearInterval(tickerTimer));
