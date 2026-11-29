const PREFIX='investment_quote:';
const FX='USDCNY',MAX_SYMBOLS=39,TTL=10*60000,SKEW=120000,DAY=86400000;
const sources=new Set(['Yahoo Finance','腾讯行情','Frankfurter / 欧洲央行参考汇率','Nasdaq 日收盘']);
const simple=obj=>obj!==null&&typeof obj==='object'&&!Array.isArray(obj);
const validSymbol=s=>typeof s==='string'&&(/^[0123569]\d{5}$/.test(s)||/^[A-Z][A-Z0-9]{0,7}(?:-[A-Z0-9]{1,3})?$/.test(s));
const positive=x=>typeof x==='number'&&Number.isFinite(x)&&x>0&&x<=1e10;
function plainDay(s){
  if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return null;
  const ms=Date.parse(s);
  return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===s?s:null;
}
function timestamp(s,{allowDay=false}={}){
  if(allowDay&&plainDay(s))return new Date(s).toISOString();
  if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}T\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(s)||!plainDay(s.slice(0,10)))return null;
  const t=Date.parse(s);
  return Number.isFinite(t)?new Date(t).toISOString():null;
}
function cleanedHistory(raw,maxDate){
  if(!Array.isArray(raw))return [];
  const dates=new Map();
  for(const item of raw.slice(-64)){
    if(!simple(item)||!plainDay(item.date)||item.date>maxDate)continue;
    dates.set(item.date,positive(item.price)?item.price:null);
  }
  return [...dates].sort((a,b)=>a[0].localeCompare(b[0])).slice(-40).map(([date,price])=>({date,price}));
}
function safeQuote(key,raw,upload,now){
  if(!simple(raw)||!validSymbol(key)||key!==raw.symbol)throw new RangeError('公共报价代码不符');
  const currency=key===FX||/^\d{6}$/.test(key)?'CNY':'USD';
  if(raw.currency!==currency)throw new RangeError('公共报价币种不符');
  if(raw.price===null&&raw.status==='missing')return null;
  const asOf=timestamp(raw.asOf,{allowDay:true}),at=timestamp(raw.fetchedAt);
  const date=plainDay(raw.sessionDate),uploadMs=Date.parse(upload);
  if(!positive(raw.price)||!date||!sources.has(raw.source)||!asOf||!at||
     !['ok','cached'].includes(raw.status)||typeof raw.stale!=='boolean'||
     Date.parse(asOf)>Date.parse(at)+SKEW||Date.parse(at)>uploadMs+SKEW||
     Date.parse(at)>now+SKEW||Date.parse(date)>uploadMs+DAY)throw new RangeError('公共报价时间、来源或价格无效');
  const prev=plainDay(raw.previousDate),base=plainDay(raw.valuationBaseDate);
  const data={symbol:key,currency,price:raw.price,sessionDate:date,
    asOf:plainDay(raw.asOf)||asOf,fetchedAt:at,source:raw.source,
    previousDate:prev&&prev<date?prev:null,previousClose:prev&&prev<date&&positive(raw.previousClose)?raw.previousClose:null,
    valuationBaseDate:base&&base<=date?base:null,valuationBasePrice:base&&base<=date&&positive(raw.valuationBasePrice)?raw.valuationBasePrice:null,
    status:raw.status,stale:raw.stale||raw.incomplete===true};
  if(key===FX)data.history=cleanedHistory(raw.history,date);
  return data;
}
function quoteOrder(q){
  return q.sessionDate+'|'+timestamp(q.asOf,{allowDay:true});
}
const upsert=`INSERT INTO runtime(id,value) VALUES(?,?)
  ON CONFLICT(id) DO UPDATE SET value=excluded.value
  WHERE json_extract(excluded.value,'$.rank') > json_extract(runtime.value,'$.rank')`;
export async function savePriceSnapshot(db,payload,now=Date.now()){
  if(!simple(payload)||!simple(payload.quotes)||!simple(payload.fx))throw new RangeError('公共报价快照格式无效');
  const upload=timestamp(payload.asOf),v=payload.valuationDate;
  if(!upload||Date.parse(upload)>now+SKEW||(v!==null&&!plainDay(v)))throw new RangeError('公共报价快照日期无效');
  const pairs=Object.entries(payload.quotes);
  if(pairs.length>MAX_SYMBOLS||Object.hasOwn(payload.quotes,FX))throw new RangeError('公共报价代码数量无效');
  const statements=[];
  for(const [key,raw] of [...pairs,[FX,payload.fx]]){
    const quote=safeQuote(key,raw,upload,now);
    if(!quote)continue;
    if(!v||quote.sessionDate>v)throw new RangeError('报价交易日超出估值日期');
    const rank=[quoteOrder(quote),quote.fetchedAt,quote.status==='ok'&&!quote.stale?'1':'0'].join('|');
    statements.push(db.prepare(upsert).bind(PREFIX+key,JSON.stringify({rank,quote})));
  }
  if(!statements.length)return {ok:true,saved:0};
  const results=await db.batch(statements);
  return {ok:true,saved:results.reduce((n,r)=>n+(r.meta?.changes||0),0)};
}
function asMirror(q,now){
  const last=Date.parse(q.fetchedAt);
  const usable=q.status==='ok'&&!q.stale&&Number.isFinite(last)&&last<=now+SKEW&&now-last<=TTL&&now-Date.parse(q.sessionDate)<6*DAY;
  return {...q,source:q.source+' · Mac 公共行情镜像',mirror:true,status:usable?'ok':'cached',stale:!usable};
}
function selectQuote(direct,mirror){
  if(!mirror)return direct;
  if(!positive(direct?.price)||!plainDay(direct.sessionDate)||!timestamp(direct.asOf,{allowDay:true}))return mirror;
  const a=quoteOrder(direct),b=quoteOrder(mirror);
  if(a!==b)return a>b?direct:mirror;
  if(direct.status==='ok'&&!direct.stale)return direct;
  if(mirror.status==='ok'&&!mirror.stale)return mirror;
  return (timestamp(direct.fetchedAt)||'')>=(timestamp(mirror.fetchedAt)||'')?direct:mirror;
}
function baseDate(q,day){
  if(!q||!positive(q.price)||!plainDay(q.sessionDate)||!day)return {valuationBaseDate:null,valuationBasePrice:null};
  if(q.sessionDate<day)return {valuationBaseDate:q.sessionDate,valuationBasePrice:q.price};
  const marks=new Map();
  for(const row of q.history||[]){if(row.date<day)marks.set(row.date,row.price);}
  for(const [date,price] of [[q.valuationBaseDate,q.valuationBasePrice],[q.previousDate,q.previousClose]]){
    if(plainDay(date)&&date<day&&(!marks.has(date)||positive(price)))marks.set(date,price);
  }
  const latest=[...marks.keys()].sort().pop();
  return {valuationBaseDate:latest??null,valuationBasePrice:latest&&positive(marks.get(latest))?marks.get(latest):null};
}
export async function applyPriceSnapshot(db,market,now=Date.now()){
  const names=[...Object.keys(market.quotes).filter(s=>s!==FX&&validSymbol(s)).slice(0,MAX_SYMBOLS),FX];
  const keys=names.map(s=>PREFIX+s);
  const sql='SELECT id,value FROM runtime WHERE id IN ('+keys.map(()=>'?').join(',')+')';
  const {results}=await db.prepare(sql).bind(...keys).all();
  const mirrored=new Map();
  for(const r of results){
    try{
      const parsed=JSON.parse(r.value),s=r.id.slice(PREFIX.length);
      if(parsed.quote?.symbol===s&&positive(parsed.quote.price))mirrored.set(s,asMirror(parsed.quote,now));
    }catch{}
  }
  const chosen=new Map();
  let day=null,mirrorCount=0;
  for(const s of names){
    const q=selectQuote(s===FX?market.fx:market.quotes[s],mirrored.get(s));
    if(!q)continue;
    chosen.set(s,q);
    if(positive(q.price)&&plainDay(q.sessionDate)&&(!day||q.sessionDate>day))day=q.sessionDate;
    if(q.mirror)mirrorCount++;
  }
  const quotes=Object.create(null);let fx=market.fx;
  for(const [s,q] of chosen){
    const merged={...q,...baseDate(q,day)};
    if(s===FX)fx=merged;else quotes[s]=merged;
  }
  return {...market,valuationDate:day,quotes,fx,mirrorCount};
}
