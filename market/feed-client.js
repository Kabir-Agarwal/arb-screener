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

function startFeeds(render,onStop=()=>{}){
  render();
  const drawTimer=setInterval(render,1000);
  for(const source of sources) connect(source);
  window.addEventListener('pagehide',()=>{
    running=false;
    clearInterval(drawTimer);
    onStop();
    for(const id of timers) clearTimeout(id);
    for(const socket of sockets) socket.close();
  });
  window.addEventListener('pageshow',event=>{if(event.persisted) location.reload();});
}
