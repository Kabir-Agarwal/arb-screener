const settings={fees:{},balances:{},extraTds:new Set(),ads:{},ready:false};
const manualSides=new Set();
let liquidity={time:0,volumes:{},fx:null};
const el=id=>document.getElementById(id);
const numInput=id=>el(id).value.trim()===''?NaN:Number(el(id).value);
el('p2pLimit').oninput=()=>{
  const value=numInput('p2pLimit');
  settings.p2pLimit=Number.isFinite(value)?Math.max(0,value):null;
  render();
};
const fmtUSD=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0});
function usdValue(asset){
  if(asset==='USD'||STABLE.has(asset)) return 1;
  if(asset==='INR') {
    const fx=liquidity.fx;
    return fx?.rate>0 && Date.now()-liquidity.time<180000?1/fx.rate:null;
  }
  const p=prices.get(['Binance','Spot','USDT',asset].join('|'));
  return p && Date.now()-p.time<limit ? p.price:null;
}
settings.usd=usdValue;
settings.volume=p=>{
  const now=Date.now(),ws=volumesWS.get([p.name,p.type,p.quote,p.coin].join('|'));
  const amount=ws && now-ws.time<120000?ws.amount:
    now-liquidity.time<120000?liquidity.volumes[p.name]?.[p.coin+p.quote]:null;
  const rate=usdValue(p.quote);
  return amount!=null && rate>0?amount*rate:null;
};
async function refreshLiquidity(){
  try{
    const response=await fetch('?marketStats=1',{cache:'no-store',signal:AbortSignal.timeout(15000)});
    if(response.ok) liquidity=await response.json();
  }catch{/* The age check expires old data if the endpoint is unavailable. */}
}
function options(select,values){for(const value of values) select.add(new Option(value,value));}
options(el('adVenue'),[...OFFSHORE]);
options(el('balanceVenue'),sources.map(s=>s.name).sort());
options(el('balanceAsset'),assetCodes.slice().sort());
el('balanceAsset').value='INR';
el('balanceVenue').value='CoinDCX';
function showAccount(){
  const venue=el('balanceVenue').value, asset=el('balanceAsset').value;
  el('funds').value=settings.balances[venue+'|'+asset]??'';
  el('taker').value=settings.fees[venue]==null?'':Number((settings.fees[venue]*100).toFixed(5));
  el('extraTds').checked=settings.extraTds.has(venue);
}
el('balanceVenue').onchange=showAccount;
el('balanceAsset').onchange=showAccount;
el('accountForm').onsubmit=event=>{
  event.preventDefault();
  const venue=el('balanceVenue').value, asset=el('balanceAsset').value;
  const balance=numInput('funds'),fee=numInput('taker');
  if(Number.isFinite(balance)) settings.balances[venue+'|'+asset]=balance;
  else delete settings.balances[venue+'|'+asset];
  if(Number.isFinite(fee)) settings.fees[venue]=fee/100;
  else delete settings.fees[venue];
  if(el('extraTds').checked) settings.extraTds.add(venue); else settings.extraTds.delete(venue);
  el('accountSummary').textContent=Object.entries(settings.balances).map(([k,v])=>k.replace('|',' / ')+' '+v).join(' · ')||'No balances entered';
  render();
};
el('ready').onchange=()=>{settings.ready=el('ready').checked;render();};
el('adForm').onsubmit=event=>{
  event.preventDefault();
  const side=el('adSide').value, min=numInput('adMin'),max=numInput('adMax');
  if(max<min){el('adMax').setCustomValidity('Maximum must cover the minimum');el('adMax').reportValidity();return;}
  settings.ads[side]={venue:el('adVenue').value,rate:numInput('adRate'),min,max,firm:el('adFirm').checked,time:Date.now()};
  manualSides.add(side);
  el('adFirm').checked=false;
  render();
};
el('adMax').oninput=el('adMin').oninput=()=>el('adMax').setCustomValidity('');
function showAds(){
  el('adStatus').textContent=['buy','sell'].map(side=>{
    const ad=settings.ads[side];
    if(!ad) return 'USDT '+side+' rate unset';
    const age=Math.max(0,(Date.now()-ad.time)/1000);
    return ad.venue+(manualSides.has(side)?' manual':' advertiser')+' USDT '+side+' ₹'+ad.rate+' · '+(age>P2P_TTL/1000?'stale':Math.floor(age)+'s old')+
      ' · ₹'+ad.min+'–'+ad.max+(ad.methods?.length?' · '+ad.methods.join(', '):'')+(ad.firm?' confirmed':' indicative');
  }).join(' | ');
}
async function refreshOffers(){
  try{
    const response=await fetch('?p2p=1',{cache:'no-store',signal:AbortSignal.timeout(8000)});
    if(!response.ok) return;
    const offers=await response.json();
    for(const side of ['buy','sell']) if(!manualSides.has(side)) settings.ads[side]=offers[side];
  }catch{/* A missing or stale ad cannot value a routed trade. */}
}
el('autoAd').onclick=()=>{
  manualSides.clear();
  settings.ads={};
  refreshOffers();
  render();
};
refreshOffers();
const offerTimer=setInterval(refreshOffers,20000);
refreshLiquidity();
const volumeTimer=setInterval(refreshLiquidity,45000);
