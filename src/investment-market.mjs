// Read-only public securities and exchange-rate snapshots. Credentials stay on the local device.
const BASE = ['510300','511010','518880','VT','VGIT','SGOV','TQQQ'];
const FX='USDCNY', HOSTS=['query1.finance.yahoo.com','query2.finance.yahoo.com'];
const MAX_EXTRA=32, MAX_BODY=512000, MAX_ENTRIES=128, MAX_AGE=45*86400;
const cachePath='/__investment_market_cache__/public-v2.json';
const iso=s=>new Date(s*1000).toISOString().replace(/\.\d{3}Z$/,'Z');
const positive=x=>typeof x==='number'&&Number.isFinite(x)&&x>0;
const zones=new Map();
function localDay(stamp,zone){
  if(!zones.has(zone))zones.set(zone,new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}));
  return zones.get(zone).format(new Date(stamp*1000));
}
function listing(s){
  if(s===FX)return ['CNY=X','CNY','Europe/London'];
  if(/^\d{6}$/.test(s))return [s+('0123'.includes(s[0])?'.SZ':'.SS'),'CNY','Asia/Shanghai'];
  return [s,'USD','America/New_York'];
}
function normal(raw){
  let s=raw.trim().toUpperCase();
  if(s===FX)return FX;
  const m=/^(?:(SH|SS|SZ))?([0123569]\d{5})(?:\.(SH|SS|SZ))?$/.exec(s);
  if(m){
    const market='0123'.includes(m[2][0])?'SZ':'SH';
    if([m[1],m[3]].some(x=>x&&x.replace('SS','SH')!==market))throw new RangeError('请检查沪深市场代码与交易所');
    return m[2];
  }
  s=s.replace(/\.US$/,'').replace(/\./g,'-');
  if(/^[A-Z][A-Z0-9]{0,7}(?:-[A-Z0-9]{1,3})?$/.test(s))return s;
  throw new RangeError('请输入沪深六位证券代码或美股代码');
}
export function marketSymbols(url){
  const query=url.searchParams||new URL(url).searchParams;
  if([...query.keys()].some(k=>k!=='symbols'))throw new RangeError('请仅传入证券代码');
  const tokens=query.getAll('symbols').flatMap(v=>v.split(',')).filter(s=>s.trim());
  if(tokens.length>BASE.length+MAX_EXTRA)throw new RangeError('请将额外证券限制在32只以内');
  const extra=[...new Set(tokens.map(normal))];
  if(extra.filter(s=>s!==FX&&!BASE.includes(s)).length>MAX_EXTRA)throw new RangeError('请将额外证券限制在32只以内');
  return [...new Set([...BASE,...extra,FX])];
}
export function parseCloudChart(symbol,body,now){
  const [ticker,currency,zone]=listing(symbol);
  const result=body?.chart?.result?.[0], meta=result?.meta;
  if(String(meta?.symbol||'').toUpperCase()!==ticker||meta.currency!==currency||
     (currency==='USD'&&meta.exchangeTimezoneName!==zone))throw Error('行情标识不符');
  const closes=result.indicators?.quote?.[0]?.close||[], stamps=result.timestamp||[], bars=new Map();
  for(let i=0;i<Math.min(stamps.length,closes.length);i++){
    if(positive(stamps[i])&&stamps[i]<=now+120)bars.set(localDay(stamps[i],zone),{price:positive(closes[i])?closes[i]:null,stamp:stamps[i]});
  }
  const stamp=meta.regularMarketTime,live=meta.regularMarketPrice;
  if(positive(stamp)&&stamp<=now+120&&positive(live)){
    const today=localDay(stamp,zone), old=bars.get(today);
    if(!old||!positive(old.price)||old.stamp<=stamp)bars.set(today,{stamp,price:live});
    const prior=[...bars.keys()].sort().filter(d=>d<today).pop(), prev=bars.get(prior);
    let reference=meta.regularMarketPreviousClose||meta.previousClose;
    if(!positive(reference)&&positive(meta.fulldayPrice)&&meta.fulldayPrice===live&&Number.isFinite(meta.fulldayChange))reference=Number((live-meta.fulldayChange).toFixed(8));
    if(prev&&prev.price==null&&positive(reference))prev.price=reference;
  }
  const dates=[...bars.keys()].sort(), sessionDate=dates.filter(d=>positive(bars.get(d).price)).pop();
  if(!sessionDate)throw Error('公开行情缺失');
  const history=dates.filter(d=>d<=sessionDate).map(date=>({date,price:bars.get(date).price}));
  const q=fromHistory(symbol,history,iso(bars.get(sessionDate).stamp),'Yahoo Finance',now);
  if(sessionDate!==dates[dates.length-1])q.incomplete=true;
  return q;
}
function fromHistory(symbol,history,asOf,source,now){
  const last=history[history.length-1],prev=history[history.length-2];
  return {symbol,currency:listing(symbol)[1],price:last.price,sessionDate:last.date,asOf,previousDate:prev?.date??null,previousClose:prev?.price??null,source,fetchedAt:iso(now),history};
}
const validDay=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const chinaCode=s=>('0123'.includes(s[0])?'sz':'sh')+s;
export function parseMainland(symbol,body,now){
  const key=chinaCode(symbol),data=body?.data?.[key], ticks=data?.qt?.[key],t=ticks?.[30];
  if(ticks?.[2]!==symbol||typeof t!=='string'||!/^\d{14}$/.test(t))throw Error('报价代码或时间不符');
  const day=t.slice(0,4)+'-'+t.slice(4,6)+'-'+t.slice(6,8);
  const stamp=Date.parse(day+'T'+t.slice(8,10)+':'+t.slice(10,12)+':'+t.slice(12)+'+08:00')/1000;
  const price=Number(ticks[3]),ref=Number(ticks[4]);
  if(!validDay(day)||!positive(stamp)||stamp>now+120||!positive(price))throw Error('报价无效');
  const bars=new Map();
  for(const row of data.day||[]){
    if(validDay(row[0])&&row[0]<=day&&positive(Number(row[2])))bars.set(row[0],Number(row[2]));
  }
  bars.set(day,price);
  const dates=[...bars.keys()].sort(),prev=dates[dates.length-2];
  if(prev&&positive(ref))bars.set(prev,ref);
  return fromHistory(symbol,dates.map(date=>({date,price:bars.get(date)})),iso(stamp),'腾讯行情',now);
}
export function parseReferenceFx(body,now){
  const today=localDay(now,'Europe/Paris');
  if(body?.base!=='USD')throw Error('汇率币种不符');
  const history=Object.entries(body.rates||{}).filter(([d,q])=>validDay(d)&&d<=today&&positive(q?.CNY))
    .map(([date,q])=>({date,price:q.CNY})).sort((a,b)=>a.date.localeCompare(b.date));
  if(!history.length)throw Error('汇率缺失');
  return fromHistory(FX,history,history[history.length-1].date,'Frankfurter / 欧洲央行参考汇率',now);
}
const knownEtfs=new Set(['VT','VGIT','SGOV','TQQQ','SPY','QQQ','VOO','VTI','TLT','IEF','BIL','GLD','IAU']);
export function parseNasdaq(symbol,body,now){
  const data=body?.data,expected=symbol.replace(/[-./]/g,'-');
  if(String(data?.symbol||'').toUpperCase().replace(/[-./]/g,'-')!==expected)throw Error('报价代码不符');
  const today=localDay(now,'America/New_York'),bars=new Map();
  for(const row of data?.tradesTable?.rows||[]){
    const d=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(row.date||'');
    if(!d)continue;
    const date=d[3]+'-'+d[1]+'-'+d[2];
    if(!validDay(date)||date>today)continue;
    const raw=String(row.close??'').replace(/[$,]/g,'').trim();
    const price=/^\d+(?:\.\d+)?$/.test(raw)?Number(raw):null;
    bars.set(date,positive(price)?price:null);
  }
  const dates=[...bars.keys()].sort(),session=dates.filter(d=>positive(bars.get(d))).pop();
  if(!session)throw Error('公开行情缺失');
  const q=fromHistory(symbol,dates.filter(d=>d<=session).map(date=>({date,price:bars.get(date)})),session,'Nasdaq 日收盘',now);
  if(session!==dates[dates.length-1])q.incomplete=true;
  return q;
}
function emptyQuote(symbol){
  return {symbol,currency:listing(symbol)[1],price:null,previousClose:null,previousDate:null,sessionDate:null,asOf:null,fetchedAt:null,source:null,history:[]};
}
async function boundedJSON(response){
  if(!response.ok||Number(response.headers.get('content-length'))>MAX_BODY||!response.body)throw Error('行情读取失败');
  const reader=response.body.getReader(), decoder=new TextDecoder();let total=0,text='';
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      total+=value.byteLength;
      if(total>MAX_BODY){await reader.cancel();throw Error('行情过长');}
      text+=decoder.decode(value,{stream:true});
    }
  }finally{reader.releaseLock();}
  return JSON.parse(text+decoder.decode());
}
function venues(symbol){
  if(/^\d{6}$/.test(symbol))return ['tencent',...HOSTS];
  if(symbol===FX)return [...HOSTS,'frankfurter'];
  return knownEtfs.has(symbol)?[...HOSTS,'nasdaq-etf']:[...HOSTS,'nasdaq-stocks','nasdaq-etf'];
}
async function requestQuote(symbol,venue,now,fetcher){
  let endpoint,parse;
  if(venue==='tencent'){
    endpoint='https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param='+chinaCode(symbol)+',day,,,28,';
    parse=body=>parseMainland(symbol,body,now);
  }else if(venue==='frankfurter'){
    const today=localDay(now,'Europe/Paris'),start=new Date(Date.parse(today)-35*86400000).toISOString().slice(0,10);
    endpoint='https://api.frankfurter.dev/v1/'+start+'..'+today+'?base=USD&symbols=CNY';
    parse=body=>parseReferenceFx(body,now);
  }else if(venue==='nasdaq-stocks'||venue==='nasdaq-etf'){
    const today=localDay(now,'America/New_York'),start=new Date(Date.parse(today)-35*86400000).toISOString().slice(0,10);
    const asset=venue==='nasdaq-etf'?'etf':'stocks',ticker=encodeURIComponent(symbol.replace(/-/g,'.'));
    endpoint='https://api.nasdaq.com/api/quote/'+ticker+'/historical?assetclass='+asset+'&fromdate='+start+'&todate='+today+'&limit=35';
    parse=body=>parseNasdaq(symbol,body,now);
  }else if(HOSTS.includes(venue)){
    const ticker=encodeURIComponent(listing(symbol)[0]);
    endpoint='https://'+venue+'/v8/finance/chart/'+ticker+'?interval=1d&range=1mo&events=div%2Csplits';
    parse=body=>parseCloudChart(symbol,body,now);
  }else{throw Error('未知行情来源');}
  const control=new AbortController(), timer=setTimeout(()=>control.abort(),4000);
  try{
    const headers={Accept:'application/json','User-Agent':'Mozilla/5.0'};
    if(venue.startsWith('nasdaq-'))headers.Referer='https://www.nasdaq.com/';
    const response=await fetcher(endpoint,{method:'GET',redirect:'manual',signal:control.signal,headers});
    return parse(await boundedJSON(response));
  }finally{clearTimeout(timer);}
}
async function batch(items,fn){
  let next=0;
  await Promise.all(Array.from({length:Math.min(6,items.length)},async()=>{
    while(next<items.length){const item=items[next++];await fn(item);}
  }));
}
function combine(a,b){
  const joined=new Map(a);
  for(const [key,value] of b){
    const old=joined.get(key);
    if(!old||value.attempt>old.attempt||(value.attempt===old.attempt&&value.ok))joined.set(key,value);
  }
  return joined;
}
function truncate(map,now){
  return new Map([...map].filter(([,v])=>v.attempt>=now-MAX_AGE).sort((a,b)=>b[1].attempt-a[1].attempt).slice(0,MAX_ENTRIES));
}
async function readCache(cache,key){
  if(!cache)return new Map();
  try{
    const data=await (await cache.match(key))?.json();
    return Array.isArray(data)?new Map(data):new Map();
  }catch{return new Map();}
}
function payload(state,symbols,now){
  const quotes=Object.create(null);
  let valuationDate=null;
  for(const symbol of symbols){
    const entry=state.get(symbol),q=entry?.quote||emptyQuote(symbol);
    const status=q.price==null?'missing':entry.ok?'ok':'cached';
    const days=q.sessionDate?(Date.parse(localDay(now,listing(symbol)[2])+'T00:00:00Z')-Date.parse(q.sessionDate+'T00:00:00Z'))/86400000:null;
    quotes[symbol]={...q,status,stale:status!=='ok'||days>4||Boolean(q.incomplete)};
    if(q.sessionDate&&(!valuationDate||q.sessionDate>valuationDate))valuationDate=q.sessionDate;
  }
  for(const [symbol,q] of Object.entries(quotes)){
    const prev=[...q.history].reverse().find(h=>valuationDate&&h.date<valuationDate);
    q.valuationBasePrice=prev?.price??null;q.valuationBaseDate=prev?.date??null;
    if(symbol!==FX)delete q.history;
  }
  const fx=quotes[FX];delete quotes[FX];
  return {asOf:iso(now),valuationDate,quotes,fx,aiConfigured:false};
}
export function createCloudInvestmentMarket({clock=()=>Date.now()/1000,cacheFor=()=>globalThis.caches?.default,fetcher=(...args)=>fetch(...args)}={}){
  let memory=new Map();
  return async function cloudInvestmentMarket(url,env){
    const symbols=marketSymbols(url),now=Math.floor(clock());
    const cache=cacheFor(env),key=new Request(new URL(cachePath,url).href);
    let state=truncate(combine(memory,await readCache(cache,key)),now);
    const due=symbols.filter(s=>{const e=state.get(s);return !e||now-e.attempt>=(e.ok?300:30);});
    if(due.length){
      const changed=new Map(),orders=new Map();
      for(const symbol of due){
        const prior=state.get(symbol),route=venues(symbol);
        const start=prior&&!prior.ok?Math.max(0,route.indexOf(prior.nextVenue)):0;
        orders.set(symbol,[...route.slice(start),...route.slice(0,start)]);
      }
      let todo=due, attempts=0;
      for(let round=0;todo.length&&round<4&&attempts<44;round++){
        const failed=[], jobs=todo.slice(0,44-attempts);
        attempts+=jobs.length;
        await batch(jobs,async symbol=>{
          const prior=state.get(symbol),route=orders.get(symbol);
          try{
            const quote=await requestQuote(symbol,route[round],now,fetcher);
            changed.set(symbol,{attempt:now,ok:true,quote});
          }catch{
            if(round+1<route.length)failed.push(symbol);
            changed.set(symbol,{attempt:now,ok:false,nextVenue:route[(round+1)%route.length],quote:prior?.quote||null});
          }
        });
        // FX and the standard ETFs get first access to the fallback request budget.
        const rank=symbol=>symbol===FX?-1:symbols.indexOf(symbol);
        todo=failed.sort((a,b)=>rank(a)-rank(b));
      }
      const latest=await readCache(cache,key);
      state=combine(combine(combine(state,latest),memory),changed);
      memory=truncate(state,now);
      if(cache){
        try{
          await cache.put(key,Response.json([...memory],{headers:{'Cache-Control':'public, max-age='+MAX_AGE}}));
        }catch{/* The isolate retains its public snapshot if the edge cache is unavailable. */}
      }
    }else{memory=state;}
    return payload(state,symbols,now);
  };
}
export const cloudInvestmentMarket=createCloudInvestmentMarket();
