const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const context=vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../market/price-gaps.js'),'utf8'),context);
const {widestGap,monitorRate}=context;
const q=(name,price,extra={})=>({name,price,quote:'INR',rankable:true,...extra});

test('rank the maximum observed difference, without requiring a book or any funds',()=>{
  const list=[q('a',105),q('b',100),q('c',130),q('d',999,{rankable:false})];
  const r=widestGap(list,false);
  assert.equal(r.low.name,'b'); assert.equal(r.high.name,'c'); assert.equal(r.difference,30);
  assert.ok(Math.abs(r.gap-30)<1e-10);assert.equal(widestGap(list,true),null);
});

test('same venue or shared books cannot manufacture a spread',()=>{
  assert.equal(widestGap([q('a',100),q('a',130,{quote:'USDT'})],false),null);
  assert.equal(widestGap([q('Inocyx',100),q('CoinSwitchX',120)],false),null);
});

test('buy at ask and sell at bid; negative executable spread gives no highlight',()=>{
  const low=q('a',100,{ask:110,bid:90}),high=q('b',108,{ask:112,bid:104});
  assert.equal(widestGap([low,high],true),null);
  high.bid=111;const r=widestGap([low,high],true);
  assert.equal(r.lo,110);assert.equal(r.hi,111);
});

test('use direct and inverse conversions, and drop expired or missing FX',()=>{
  const books=new Map([['CoinDCX|Spot|INR|USDT',{time:100000,price:100}],
    ['Binance|Spot|USDT|USDC',{time:100000,price:0.98}]]);
  assert.equal(monitorRate('INR',books,101000,30000),.01);
  assert.equal(monitorRate('USDC',books,101000,30000),.98);
  assert.equal(monitorRate('USD',books,101000,30000),null);
  assert.equal(monitorRate('INR',books,140000,30000),null);
});
