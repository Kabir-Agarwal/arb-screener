const markets = [['Spot','USDT'],['Spot','INR'],['Spot','USD'],['Perpetual','INR'],['Perpetual','USD'],['Perpetual','USDT']];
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
const FEES={'Binance':.001,'OKX':.001,'KuCoin':.001,'Gate.io':.001,'Crypto.com':.00075,'WazirX':.002};
function fee(name,quote){return name==='CoinDCX'?(quote==='INR'?.005:.0017)*1.18:FEES[name];}
function bestRoute(list){
  let best=null;
  for(const buy of list) for(const sell of list){
    if(buy.name===sell.name || !buy.ask || !sell.bid || Math.abs(buy.time-sell.time)>5000) continue;
    // CoinDCX B-prefixed USDT books use Binance liquidity.
    if(buy.quote==='USDT' && [buy.name,sell.name].includes('CoinDCX') && [buy.name,sell.name].includes('Binance')) continue;
    const ratio=sell.bid/buy.ask;
    if(ratio<.85 || ratio>1.15 || (best && ratio<=best.ratio)) continue;
    best={buy,sell,ratio};
  }
  return best;
}
function render(){
  const now=Date.now();
  for(const [key,v] of prices) if(now-v.time>limit) prices.delete(key);
  const values=[...prices.values()];
  const [type,quote]=menu.value.split('|');
  const selected=values.filter(v=>v.type===type && v.quote===quote);
  const venues=[...new Set(selected.map(v=>v.name))].sort();
  const live=new Set(values.map(v=>v.name));
  document.getElementById('wsstat').textContent=venues.length+' venues in this market · '+live.size+' streaming overall';
  document.getElementById('venueDirectory').firstElementChild.textContent='Exchange directory · '+VENUES.filter(v=>v.entities.length).length+' requested names';
  for(const v of VENUES){
    const count=new Set(values.filter(p=>p.name===v.name).map(p=>p.coin)).size;
    directoryStatus.get(v.name).textContent=connections.has(v.name)
      ?v.status+' · '+(count?count+'/'+COINS.length+' coins live':connections.get(v.name)):v.status;
  }
  document.getElementById('wshead').innerHTML='<tr><th>Coin</th>'+venues.map(v=>'<th class=n>'+esc(v)+'</th>').join('')+'</tr>';
  document.getElementById('wsrows').innerHTML=COINS.map(c=>{
    const cells=venues.map(v=>{
      const p=prices.get([v,type,quote,c].join('|'));
      return p?'<td class=n title="'+(p.bid?'Bid '+format.format(p.bid)+' / Ask '+format.format(p.ask):p.label)+'">'+format.format(p.price)+'<span class=q>'+p.label+' · '+Math.max(0,Math.floor((now-p.time)/1000))+'s</span></td>':'<td class=n>—</td>';
    });
    return '<tr><td>'+c+'</td>'+cells.join('')+'</tr>';
  }).join('');
  const result=[];
  if(type==='Spot') for(const c of COINS){
    const r=bestRoute(selected.filter(p=>p.coin===c));
    if(!r) continue;
    const {buy,sell,ratio}=r,b=fee(buy.name,quote),s=fee(sell.name,quote);
    const net=b==null||s==null?'—':((ratio*(1-s)/(1+b)-1)*100).toFixed(3)+'%';
    result.push('<tr><td>'+c+'</td><td>'+esc(buy.name)+'</td><td class=n>'+format.format(buy.ask)+'</td><td>'+esc(sell.name)+'</td><td class=n>'+format.format(sell.bid)+'</td><td class=n>'+((ratio-1)*100).toFixed(3)+'%</td><td class=n>'+net+'</td></tr>');
  }
  document.getElementById('wsgaps').innerHTML=result.join('')||'<tr><td colspan=7>'+(type==='Spot'?'Waiting for comparable live bids and asks.':'Select a spot market to compare bids and asks.')+'</td></tr>';
}
menu.addEventListener('change',render);
render();
const drawTimer=setInterval(render,1000);
for(const source of sources) connect(source);
window.addEventListener('pagehide',()=>{
  running=false;clearInterval(drawTimer);
  for(const id of timers) clearTimeout(id);
  for(const s of sockets) s.close();
});
window.addEventListener('pageshow',event=>{if(event.persisted) location.reload();});
