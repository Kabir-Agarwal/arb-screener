const markets = [['Routed','INR'],['Spot','USDT'],['Spot','USDC'],['Spot','INR'],['Spot','USD'],['Perpetual','INR'],['Perpetual','USD'],['Perpetual','USDT']];
const menu=document.getElementById('market');
for(const [type,quote] of markets) menu.add(new Option(type+' · '+quote,type+'|'+quote));
const sockets=new Set(), timers=new Set();
let running=true;
function schedule(fn,ms) {
  const id=setTimeout(()=>{timers.delete(id);if(running) fn();},ms);
  timers.add(id);
  return id;
}
async function connect(source,attempt=0) {
  if(!running) return;
  const {name}=source;
  connections.set(name,'Connecting');
  if(attempt && source.eventStream){
    const events=new EventSource(source.eventStream);
    connections.set(name,'Waiting for quotes');
    events.onmessage=e=>{try{source.message(JSON.parse(e.data));}catch{}};
    events.onerror=()=>connections.set(name,'Reconnecting');
    sockets.add(events);
    return;
  }
  let socket;
  const retry=()=>{if(running){connections.set(name,'Reconnecting');schedule(()=>connect(source,attempt+1),Math.min(60000,2000*2**Math.min(attempt,5))+Math.random()*1000);}};
  try {
    const url=typeof source.url==='function'?await source.url():source.url;
    if(!running) return;
    socket=new WebSocket(url);
  } catch { retry();return; }
  sockets.add(socket);
  socket.binaryType='arraybuffer';
  const localTimers=[];
  function raw(s){if(socket.readyState===WebSocket.OPEN) socket.send(s);}
  const ctx={raw,send:value=>raw(JSON.stringify(value)),
    every:(fn,ms)=>localTimers.push(setInterval(fn,ms)),later:(fn,ms)=>localTimers.push(setTimeout(fn,ms))};
  const timeout=setTimeout(()=>socket.close(),15000);
  let lastFrame=Date.now(), opened=lastFrame;
  socket.onopen=()=>{
    clearTimeout(timeout);connections.set(name,'Waiting for quotes');
    ctx.every(()=>{if(Date.now()-lastFrame>90000) socket.close();},15000);
    source.open?.(ctx);
  };
  async function receive(data){
    let rawData=data;
    if(data instanceof ArrayBuffer){
      const bytes=new Uint8Array(data);
      rawData=bytes[0]===31 && bytes[1]===139
        ?await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
        :new TextDecoder().decode(bytes);
    }
    if(socket.readyState!==WebSocket.OPEN || rawData==='pong') return;
    source.message(source.rawMessage?rawData:JSON.parse(rawData),ctx);
  }
  socket.onmessage=e=>{
    if(Date.now()-opened>30000) attempt=0;
    lastFrame=Date.now();
    receive(e.data).catch(()=>{});
  };
  socket.onerror=()=>socket.close();
  socket.onclose=()=>{
    clearTimeout(timeout);
    for(const id of localTimers) clearInterval(id);
    sockets.delete(socket);
    for(const [key,v] of prices) if(v.name===name) prices.delete(key);
    retry();
  };
}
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

const percent=n=>Number.isFinite(n)?n.toFixed(3)+'%':'—';
function maxProfit(r){
  if(r.profit==null) return '—';
  return format.format(r.profit)+' '+r.start+'<span class=q> on '+format.format(r.size)+' '+r.start+'</span>';
}
function metrics(r){
  let status=r.reasons.join(' · ') || (r.actionable?'Tradable on entered terms':'Net cash ≤ 0');
  if(r.tds) status+=' · '+r.tds+' withholding'+(r.tds>1?'s':'');
  return '<td>'+percent(r.gross)+'</td><td>'+percent(r.net)+'</td><td>'+
    (r.minVol==null?'—':fmtUSD.format(r.minVol))+'</td><td>'+maxProfit(r)+'</td><td>'+esc(status)+'</td>';
}
function render(){
  const now=Date.now();
  for(const [key,v] of prices) if(now-v.time>limit) prices.delete(key);
  const values=[...prices.values()];
  const spotBooks=values.filter(v=>v.type==='Spot');
  const [type,quote]=menu.value.split('|'), mixed=type==='Routed';
  const selected=values.filter(p=>coinSet.has(p.coin) && (mixed?
    p.type==='Spot' && ((DIRECT.has(p.name)&&p.quote==='INR')||(OFFSHORE.has(p.name)&&p.quote==='USDT')):
    p.type===type && p.quote===quote));
  const venues=[...new Set(selected.map(v=>v.name))].sort();
  el('wsstat').textContent=venues.length+' venues in this market · '+new Set(values.map(v=>v.name)).size+' streaming';
  el('venueDirectory').firstElementChild.textContent='Exchange directory · '+VENUES.filter(v=>v.entities.length).length+' requested names';
  for(const v of VENUES){
    const count=new Set(values.filter(p=>p.name===v.name&&coinSet.has(p.coin)).map(p=>p.coin)).size;
    directoryStatus.get(v.name).textContent=connections.has(v.name)?v.status+' · '+(count?count+'/'+COINS.length+' coins live':connections.get(v.name)):v.status;
  }
  showAds();
  el('routeHint').textContent=mixed?'Both directions use the recorded P2P offer for the USDT venue. An unset or expired rate prevents valuation.':'Spot gaps compare matching quote currencies. A dash indicates missing inputs.';
  el('wshead').innerHTML='<tr><th>Coin</th>'+venues.map(v=>'<th class=n>'+esc(v)+(mixed?' · '+(DIRECT.has(v)?'INR':'USDT'):'')+'</th>').join('')+'</tr>';
  const matrix=[],routeRows=[];
  for(const coin of COINS){
    const list=selected.filter(p=>p.coin===coin);
    const route=type==='Perpetual'?null:bestSpatial(coin,list,mixed,settings,now);
    const buy=route?.steps.find(s=>s.side==='buy'), sell=route?.steps.find(s=>s.side==='sell');
    const cells=venues.map(v=>{
      const p=list.find(x=>x.name===v);
      if(!p) return '<td class=n>—</td>';
      const role=route?.gross>0 && (p===buy.p?'buy':p===sell.p?'sell':'');
      const px=role==='buy'?p.ask:role==='sell'?p.bid:p.price;
      const badge=role==='buy'?'buy ask':role==='sell'?'sell bid':p.label;
      const style=role?(route.actionable?' fill':' edge'):'';
      return '<td class="n'+style+'">'+format.format(px)+'<span class=q>'+badge+' · '+Math.max(0,Math.floor((now-p.time)/1000))+'s</span></td>';
    });
    matrix.push('<tr><td>'+coin+'</td>'+cells.join('')+'</tr>');
    if(route){
      let path=esc(buy.venue)+' '+format.format(buy.p.ask)+' '+buy.p.quote+' → '+esc(sell.venue)+' '+format.format(sell.p.bid)+' '+sell.p.quote;
      const ad=route.steps.find(s=>s.ad);
      if(ad) path+=' · P2P '+format.format(ad.ad.rate)+' INR/USDT';
      routeRows.push('<tr><td>'+coin+'</td><td>'+path+'</td>'+metrics(route)+'</tr>');
    }
  }
  el('wsrows').innerHTML=matrix.join('');
  el('wsgaps').innerHTML=routeRows.join('')||'<tr><td colspan=7>'+(mixed?'Awaiting a fresh P2P rate and matching spot books.':type==='Spot'?'Awaiting two comparable books.':'Perpetuals are excluded from pure spot arbitrage.')+'</td></tr>';
  const family=el('cycleType').value;
  const loops=cycles(spotBooks,settings,now).filter(r=>r.kind===family).sort((a,b)=>Number(b.actionable)-Number(a.actionable)||(b.net??-Infinity)-(a.net??-Infinity)||b.gross-a.gross);
  el('cycleCount').textContent=loops.length+' distinct directed loops';
  const visible=el('allCycles').checked?loops:loops.slice(0,12);
  el('cycleRows').innerHTML=visible.map(r=>'<tr><td>'+esc(r.steps[0].venue)+'</td><td>'+[r.start,...r.steps.map(s=>s.to)].join(' → ')+'</td>'+metrics(r)+'</tr>').join('')||'<tr><td colspan=7>Awaiting three live pairs on one venue.</td></tr>';
}
el('allCycles').onchange=el('cycleType').onchange=render;
menu.addEventListener('change',render);
render();
const drawTimer=setInterval(render,1000);
for(const source of sources) connect(source);
window.addEventListener('pagehide',()=>{
  running=false;clearInterval(drawTimer);clearInterval(volumeTimer);clearInterval(offerTimer);
  for(const id of timers) clearTimeout(id);
  for(const s of sockets) s.close();
});
window.addEventListener('pageshow',event=>{if(event.persisted) location.reload();});
