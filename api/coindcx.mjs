import http from 'node:http';
import {pathToFileURL} from 'node:url';
import WebSocket, {WebSocketServer} from 'ws';
import coins from '../market/coins.json' with {type:'json'};

// One read-only upstream per warm instance, shared by its connected browsers.
const wss=new WebSocketServer({noServer:true,maxPayload:1024});
const listeners=new Set();
const pairs=new Set(coins.flatMap(c=>[c+'USDT',c+'INR']));
pairs.add('USDTINR');
let upstream, retryTimer;
function broadcast(event,data){
  const text=JSON.stringify({event,data});
  for(const listener of listeners) listener.send(text);
}
function start(){
  if(upstream || !listeners.size) return;
  const ws=new WebSocket('wss://stream-spot.coindcx.com/socket.io/?EIO=4&transport=websocket',
    {handshakeTimeout:8000,maxPayload:4*1024*1024});
  upstream=ws;
  const timers=[];
  const join=channelName=>ws.send('42'+JSON.stringify(['join',{channelName}]));
  ws.on('message',buffer=>{
    try{
      const packet=buffer.toString();
      if(packet==='2') return ws.send('3');
      if(packet.startsWith('0')) return ws.send('40');
      if(packet.startsWith('40')){
        join('currentPrices@spot@1s');
        join('I-USDT_INR@orderbook@20');
        let i=0;
        for(const coin of coins) for(const [prefix,quote] of [['I','INR'],['B','USDT']]){
          const room=prefix+'-'+coin+'_'+quote+'@orderbook@20';
          timers.push(setTimeout(()=>{if(ws.readyState===WebSocket.OPEN) join(room);},++i*180));
        }
        return;
      }
      if(!packet.startsWith('42')) return;
      const [event,body]=JSON.parse(packet.slice(2));
      if(!['currentPrices@spot#update','depth-snapshot'].includes(event)) return;
      const d=typeof body.data==='string'?JSON.parse(body.data):body.data;
      if(event==='depth-snapshot' && pairs.has(d.s)) broadcast(event,d);
      if(event==='currentPrices@spot#update' && d.prices){
        const prices=Object.fromEntries(Object.entries(d.prices).filter(([p])=>pairs.has(p)));
        if(Object.keys(prices).length) broadcast(event,{prices,ts:d.ts});
      }
    }catch{/* Ignore incomplete exchange frames. */}
  });
  ws.on('error',()=>ws.terminate());
  ws.on('close',()=>{
    timers.forEach(clearTimeout);
    if(upstream!==ws) return;
    upstream=null;
    if(listeners.size) retryTimer=setTimeout(start,3000);
  });
}
function attach(send,close){
  const client={send};
  listeners.add(client);
  start();
  close(()=>{
    listeners.delete(client);
    if(listeners.size===0){
      clearTimeout(retryTimer);
      upstream?.terminate();
    }
  });
}
const server=http.createServer((req,res)=>{
  if(!req.headers.accept?.includes('text/event-stream')){
    res.writeHead(200,{'content-type':'application/json'});return res.end('{"feed":"CoinDCX"}');
  }
  res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-store','x-accel-buffering':'no'});
  res.write(': connected\n\n');
  const beat=setInterval(()=>res.write(': heartbeat\n\n'),12000);
  attach(text=>{if(res.writableLength<262144) res.write('data: '+text+'\n\n');},done=>{
    res.on('close',()=>{clearInterval(beat);done();});
  });
});
server.on('upgrade',(req,socket,head)=>{
  wss.handleUpgrade(req,socket,head,client=>{
    client.on('error',()=>client.terminate());
    attach(text=>{if(client.readyState===WebSocket.OPEN && client.bufferedAmount<262144) client.send(text);},
      done=>client.on('close',done));
  });
});
if(process.argv[1] && process.argv[2]==='--local' && import.meta.url===pathToFileURL(process.argv[1]).href){
  server.listen(0,'127.0.0.1',()=>console.log(server.address().port));
}
export default server;
