const coinSet = new Set(COINS);
const prices = new Map();
const volumesWS = new Map();
const assetCodes = [...COINS,"INR","USD","USDT","USDC","TUSD","DAI","FDUSD"].sort((a,b)=>b.length-a.length);
const connections = new Map();
const limit = 30000;
const sources = [];

function marketPair(symbol) {
  const compact=String(symbol).toUpperCase().replace(/[-/_, ]/g,'');
  for(const quote of assetCodes){
    if(!compact.endsWith(quote)) continue;
    const coin=compact.slice(0,-quote.length);
    if(coin!==quote && assetCodes.includes(coin)) return [coin,quote];
  }
  return null;
}
function epoch(value) {
  if (value == null) return Date.now();
  const n = Number(value);
  if (!Number.isFinite(n)) return Date.parse(value);
  if (n > 1e14) return n / 1000;
  return n < 1e11 ? n * 1000 : n;
}
function valid(n) { return Number.isFinite(n) && n > 0; }
function publish(name, type, symbol, bid, ask, fallback, stamp, label='last', bidQty, askQty, turnover) {
  const pair = marketPair(symbol);
  if (!pair) return;
  bid = Number(bid); ask = Number(ask); fallback = Number(fallback);
  const book = valid(bid) && valid(ask) && bid <= ask;
  if (!book && !valid(fallback)) return;
  const time = epoch(stamp), now = Date.now();
  if (!valid(time) || now-time > limit || time-now > 5000) return;
  const [coin, quote] = pair;
  const key = [name,type,quote,coin].join('|');
  if ((prices.get(key)?.time || 0) > time) return;
  if(valid(Number(turnover))) volumesWS.set(key,{amount:Number(turnover),time});
  prices.set(key,{name,type,quote,coin,bidQty:Number(bidQty),askQty:Number(askQty),bid:book?bid:null,ask:book?ask:null,
    price:book?(bid+ask)/2:fallback, label:book?'mid':label, time});
}
function stream(name, url, open, message, options={}) {
  sources.push({name,url,open,message,...options});
}
function socketIO(name, host, options, join, message) {
  const ns = options.namespace ? '/'+options.namespace+',' : '';
  const path = options.path || '/socket.io/';
  stream(name,'wss://'+host+path+'?EIO=4&transport=websocket',null,(raw,ctx)=>{
    if (raw === '2') return ctx.raw('3');
    if (raw.startsWith('0')) return ctx.raw('40'+ns);
    if (raw.startsWith('40'+ns)) {
      const emit = (event,data)=>ctx.raw('42'+ns+JSON.stringify([event,data]));
      return join?.(emit,ctx);
    }
    if (raw.startsWith('42'+ns)) {
      const [event,data] = JSON.parse(raw.slice(2+ns.length));
      message(event,data,ctx);
    }
  },{...options,rawMessage:true});
}
const spot = (name,symbol,bid,ask,last,stamp,bidQty,askQty,turnover)=>publish(name,'Spot',symbol,bid,ask,last,stamp,'last',bidQty,askQty,turnover);
const perp = (name,symbol,bid,ask,last,stamp,label)=>publish(name,'Perpetual',symbol,bid,ask,last,stamp,label);
function first(levels) { return levels?.[0]?.[0]; }
function batches(list,size) {
  const result=[];
  for (let start=0;start<list.length;start+=size) result.push(list.slice(start,start+size));
  return result;
}
const pairs = (suffix)=>COINS.map(c=>c+suffix);
stream('BuyUcoin','wss://ws.buyucoin.com/market',ctx=>{
  const symbols=COINS.flatMap(c=>[c+'-INR',c+'-USDT']);
  symbols.forEach((s,i)=>ctx.later(()=>ctx.send({op:'subscribe',channel:'liveOrders_'+s}),i*150));
  ctx.every(()=>ctx.send({op:'ping'}),15000);
},j=>{
  if(j.nsp?.startsWith('liveOrders_') && Number(j.data?.size)>0)
    publish('BuyUcoin','Spot',j.nsp.slice(11),null,null,j.data.price,j.data.time,'order');
});
// Coin priced in each stable (linear) + coin priced in BTC/ETH/BNB bridge legs (enables full triangular) + stable/major cross. All real pairs, stays well under the 1024-stream cap.
stream('Binance','wss://data-stream.binance.vision/ws',ctx=>{
  const stables=['USDT','USDC','FDUSD','TUSD','DAI'];
  const bases=['BTC','ETH','BNB'];
  const cross=[...bases,'SOL'].filter(c=>COINS.includes(c)).concat(stables);
  const set=new Set();
  for(const c of COINS) for(const s of stables) set.add(c+s);
  for(const c of COINS) for(const b of bases) if(c!==b) set.add(c+b);
  for(const a of cross) for(const b of cross) if(a!==b) set.add(a+b);
  ctx.send({method:'SUBSCRIBE',params:[...set].map(s=>s.toLowerCase()+'@bookTicker'),id:1});
},d=>{if(d.s) spot('Binance',d.s,d.b,d.a,null,null,d.B,d.A);});
stream('OKX','wss://ws.okx.com:8443/ws/v5/public',ctx=>{
  ctx.send({op:'subscribe',args:pairs('-USDT').map(instId=>({channel:'tickers',instId}))});
  ctx.every(()=>ctx.raw('ping'),20000);
},j=>{for(const d of j.data||[]) spot('OKX',d.instId,d.bidPx,d.askPx,d.last,d.ts,d.bidSz,d.askSz,d.volCcy24h);});
stream('Bybit','wss://stream.bybit.com/v5/public/spot',ctx=>{
  for (const args of batches(pairs('USDT').map(p=>'orderbook.1.'+p),10)) ctx.send({op:'subscribe',args});
  ctx.every(()=>ctx.send({op:'ping'}),20000);
},j=>{if(j.data?.s) spot('Bybit',j.data.s,first(j.data.b),first(j.data.a),null,j.ts,j.data.b?.[0]?.[1],j.data.a?.[0]?.[1]);});
stream('Coinbase','wss://ws-feed.exchange.coinbase.com',ctx=>{
  // Send one request per product so a delisting cannot invalidate a batch.
  [...pairs('-USD'),...pairs('-USDT'),'BTC-INR','ETH-INR','SOL-INR','USDC-INR','USDT-USD'].forEach((p,i)=>ctx.later(()=>ctx.send({type:'subscribe',product_ids:[p],channels:['ticker']}),i*260));
},j=>{if(j.type==='ticker') spot('Coinbase',j.product_id,j.best_bid,j.best_ask,j.price,j.time,j.best_bid_size,j.best_ask_size,Number(j.volume_24h)*Number(j.price));});
stream('KuCoin',async()=>{
  const r=await fetch('?kucoin=1',{cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!r.ok) throw Error('Token request failed');
  return (await r.json()).url;
},null,(j,ctx)=>{
  if(j.type==='welcome'){
    ctx.send({id:'1',type:'subscribe',topic:'/market/ticker:all',response:true});
    ctx.every(()=>ctx.send({id:String(Date.now()),type:'ping'}),9000);
  }
  if(j.type==='message') spot('KuCoin',j.subject,j.data.bestBid,j.data.bestAsk,j.data.price,null,j.data.bestBidSize,j.data.bestAskSize);
});
stream('Gate.io','wss://api.gateio.ws/ws/v4/',ctx=>
  ctx.send({time:Math.floor(Date.now()/1000),channel:'spot.book_ticker',event:'subscribe',payload:pairs('_USDT')}),
  j=>{if(j.event==='update') spot('Gate.io',j.result.s,j.result.b,j.result.a,null,j.result.t,j.result.B,j.result.A);});
stream('Crypto.com','wss://stream.crypto.com/exchange/v1/market',ctx=>{
  ctx.later(()=>ctx.send({id:1,method:'subscribe',params:{channels:pairs('_USDT').map(p=>'ticker.'+p)}}),1100);
},(j,ctx)=>{
  if(j.method==='public/heartbeat') ctx.send({id:j.id,method:'public/respond-heartbeat'});
  if(j.result?.channel==='ticker') for(const d of j.result.data||[]) spot('Crypto.com',d.i,d.b,d.k,d.a,d.t);
});
const relayEndpoint=new URL(RELAY_URL,location.href);
const relaySocket=new URL(relayEndpoint);
relaySocket.protocol=relaySocket.protocol==='https:'?'wss:':'ws:';
stream('CoinDCX',relaySocket.href,null,({event,data:d})=>{
  if(event==='currentPrices@spot#update' && d?.prices) {
    for(const [symbol,price] of Object.entries(d.prices)){
      const pair=marketPair(symbol);
      if(pair && !freshBook('CoinDCX','Spot',pair)) spot('CoinDCX',symbol,null,null,price,d.ts);
    }
  }
  if(event==='depth-snapshot' && d?.bids && d.asks) {
    const best=(side,choose)=>Object.entries(side).filter(([p,q])=>Number(p)>0 && Number(q)>0).reduce((a,b)=>!a||choose(Number(b[0]),Number(a[0]))?b:a,null);
    const bid=best(d.bids,(a,b)=>a>b), ask=best(d.asks,(a,b)=>a<b);
    if(bid && ask) spot('CoinDCX',d.s,bid[0],ask[0],null,d.ts,bid[1],ask[1]);
  }
},{eventStream:relayEndpoint.href});
function freshBook(name,type,[coin,quote]){
  const v=prices.get([name,type,quote,coin].join('|'));
  return v?.bid && Date.now()-v.time < 3000;
}
socketIO('CoinSwitchX','ws.coinswitch.co',{namespace:'coinswitchx',path:'/pro/realtime-rates-socket/spot/coinswitchx/'},
  emit=>COINS.forEach(c=>emit('FETCH_ORDER_BOOK_CS_PRO',{event:'subscribe',pair:c+',INR'})),
  (event,d)=>{if(event==='FETCH_ORDER_BOOK_CS_PRO' && d.s) spot('CoinSwitchX',d.s,first(d.bids),first(d.asks),null,d.timestamp,d.bids?.[0]?.[1],d.asks?.[0]?.[1]);});
stream('WazirX','wss://stream.wazirx.com/stream',ctx=>{
  ctx.send({event:'subscribe',streams:[...COINS,'USDT'].flatMap(c=>(c==='USDT'?['inr']:['inr','usdt']).map(q=>c.toLowerCase()+q+'@depth10@100ms'))});
},j=>{const d=j.data;if(d?.s) spot('WazirX',d.s,first(d.b),first(d.a),null,d.E,d.b?.[0]?.[1],d.a?.[0]?.[1]);});
stream('Valr','wss://api.valr.com/ws/trade',ctx=>{
  for(const pair of pairs('USDT')) ctx.send({type:'SUBSCRIBE',subscriptions:[{event:'AGGREGATED_ORDERBOOK_UPDATE',pairs:[pair]}]});
},j=>{if(j.type==='AGGREGATED_ORDERBOOK_UPDATE') spot('Valr',j.currencyPairSymbol,j.data.Bids?.[0]?.price,j.data.Asks?.[0]?.price,null,j.data.LastChange);});
stream('eXchange1','wss://ws.exchange1.com/kline-api/ws',ctx=>{
  for(const c of COINS) ctx.send({event:'sub',params:{channel:'market_'+c.toLowerCase()+'usdt_depth_step0',cb_id:c}});
},(j,ctx)=>{
  if(j.ping) return ctx.send({pong:j.ping});
  if(j.tick) spot('eXchange1',String(j.channel).split('_')[1],first(j.tick.buys),first(j.tick.asks),null,j.ts);
});
socketIO('BitDelta','api.bitdelta.in',{namespace:'price_change'},null,(event,list)=>{
  if(event==='prices') for(const [pair,price] of list) spot('BitDelta',pair,null,null,price);
});
socketIO('Giottus','socket.giottus.com',{namespace:'trade'},emit=>emit('init2',JSON.stringify({coinpair:'BTC/INR'})),
  (event,input)=>{if(event==='coinpairprice'){const d=typeof input==='string'?JSON.parse(input):input; spot('Giottus',d.cp,null,null,d.p);}});
socketIO('KoinBX','kbx-dev.webpubsub.azure.com',{path:'/clients/socketio/hubs/KoinBX_Hub/'},
  (emit,ctx)=>{emit('joinPair',{pairName:'BTC-INR'});ctx.every(()=>emit('ping'),20000);},
  (event,d)=>{if(event==='ticker') spot('KoinBX',d.pairName,null,null,d.price,d.timestamp);});
socketIO('Inocyx','liqprodalb.inocyx.com',{},emit=>{
  for(const q of ['inr','usdt']) emit('subscribe_pair_price',{pair:'connect_'+q});
},(event,d)=>{if(event==='pair-price-usdt'||event==='pair-price-inr') spot('Inocyx',d.pair,null,null,d.price,d.timestamp);});
stream('Delta Exchange','wss://public-socket.india.delta.exchange',ctx=>
  ctx.send({type:'subscribe',payload:{channels:[{name:'ob_l2',symbols:pairs('USD')}]}}),
  d=>{if(d.type==='ob_l2') perp('Delta Exchange',d.sy,first(d.b),first(d.a),null,d.ts);});
socketIO('Pi42','fawss.pi42.com',{},emit=>emit('subscribe',{params:COINS.map(c=>c.toLowerCase()+'inr@markPrice')}),
  (e,d)=>{if(e==='markPriceUpdate') perp('Pi42',d.s,null,null,d.p,d.E,'mark');});
stream('Mudrex','wss://trade.mudrex.com/fapi/v1/price/ws/linear',ctx=>
  ctx.send({id:1,method:'SUBSCRIBE',params:['ticker@1s'],assets:pairs('usdt').map(s=>s.toLowerCase())}),
  j=>{if(j.stream==='ticker@1s') for(const d of j.data||[]) perp('Mudrex',d.s,null,null,d.p);});
