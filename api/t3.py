P=r"""function mo(n){return"$"+Number(n).toLocaleString()}
function stats(){var np=D.filter(function(d){return d.net>0}).length;document.getElementById('st').innerHTML=[["Opportunities",M.opps.toLocaleString()],["Net-positive",np.toLocaleString()],["Venues",M.venues_live+" / "+M.venues_total],["Coins",M.coins.toLocaleString()],["Scan",last?M.seconds+"s":"..."]].map(function(x){return '<div class=c><div class=k>'+x[0]+'</div><div class=v>'+x[1]+'</div></div>'}).join('')}
function safe(x){var e=document.createElement('span');e.textContent=x;return e.innerHTML}
var sk="net",sd=-1;
var collapsed={strong:false,mod:false,thin:true,neg:true};
var TIERS=[{k:"strong",lab:"Strong",rng:"net &gt; 2%",col:"var(--dim)",f:function(d){return d.net>2}},{k:"mod",lab:"Moderate",rng:"net 0.5-2%",col:"#2bb3d4",f:function(d){return d.net>0.5&&d.net<=2}},{k:"thin",lab:"Thin",rng:"net 0-0.5%",col:"var(--warn)",f:function(d){return d.net>0&&d.net<=0.5}},{k:"neg",lab:"Negative after fees",rng:"net &le; 0%",col:"var(--red)",f:function(d){return d.net<=0}}];
function cell(d,i){return '<tr><td class=rk>'+(i+1)+'</td><td>'+safe(d.coin)+' <span class=q>'+safe(d.quote)+'</span></td><td>'+safe(d.buy)+'</td><td class=n>'+nf(d.buy_px)+'</td><td>'+safe(d.sell)+'</td><td class=n>'+nf(d.sell_px)+'</td><td class=n>'+d.gap.toFixed(2)+'%</td><td class="n hs" style="color:var(--dim)">'+d.fees.toFixed(2)+'%</td><td class=n style="color:'+'var(--ink)'+';font-weight:700">'+d.net.toFixed(2)+'%</td><td class="n hs">'+d.venues+'</td><td class="n hs">'+mo(d.vol)+'</td><td title="needs live order-book depth — see the top opportunities table">&mdash;</td></tr>'}
function rnd(){
 var q=document.getElementById('q').value.toLowerCase(),mg=parseFloat(document.getElementById('mg').value)||0;
 var r=D.filter(function(d){if(d.gap<mg)return false;if(q){if((d.coin+" "+d.id+" "+d.quote+" "+d.buy+" "+d.sell).toLowerCase().indexOf(q)<0)return false}return true});
 r.sort(function(a,b){var x=a[sk],y=b[sk];if(typeof x==="string"){x=x.toLowerCase();y=(y||"").toLowerCase()}return x<y?sd:x>y?-sd:0});
 var html="";
 TIERS.forEach(function(T){var g=r.filter(T.f);if(!g.length)return;var open=!collapsed[T.k];html+='<tr class=trh data-k="'+T.k+'"><td colspan=12><span class=tg>'+(open?'&#9662;':'&#9656;')+'</span><b style="color:'+T.col+'">'+T.lab+'</b><span class=rng>'+T.rng+'</span><span class=tc>'+g.length+' pairs</span></td></tr>';if(open)html+=g.slice(0,400).map(cell).join('')});
 document.getElementById('rows').innerHTML=html||'<tr><td colspan=12 style="color:var(--dim);padding:20px">No rows match.</td></tr>';
 document.getElementById('ct').textContent=r.length.toLocaleString()+" pairs";
}
Array.prototype.forEach.call(document.querySelectorAll('thead th'),function(th){th.onclick=function(){var k=th.getAttribute('data-k');if(!k)return;if(sk===k)sd=-sd;else{sk=k;sd=(k==="coin"||k==="buy"||k==="sell")?1:-1}rnd()}});
document.getElementById('rows').addEventListener('click',function(e){var t=e.target;while(t&&t.nodeName!=="TR")t=t.parentNode;if(t&&(""+t.className).indexOf("trh")>=0){var k=t.getAttribute('data-k');collapsed[k]=!collapsed[k];rnd()}});
document.getElementById('q').oninput=rnd;document.getElementById('mg').oninput=rnd;
document.getElementById('foot').textContent="Indicative net cash includes taker fees, 0.5% slippage on each leg and 1% withholding on INR sells. The smaller venue must have at least $10,000 of 24h volume. Stablecoin turnover uses approximate USD parity. INR turnover uses a dated USD/INR reference. Transfer costs are excluded.";
stats();rnd();
var last=0, scanning=false;
function poll(){if(scanning)return;scanning=true;fetch('?json=1&t='+Date.now(),{cache:'no-store'}).then(function(r){return r.json()}).then(function(j){if(j&&j.data){D=j.data;M=j.meta;last=Date.now();stats();rnd()}}).catch(function(){}).finally(function(){scanning=false})}
poll();setInterval(poll,5000);
setInterval(function(){var el=document.getElementById('live');if(el)el.textContent=last?'REST scan updated '+Math.round((Date.now()-last)/1000)+'s ago':'Waiting for REST scan'},1000);
</script>
__LIVE_SCRIPTS__
</body></html>"""
