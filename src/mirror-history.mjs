const symbolPattern=/^(?:[A-Z][A-Z0-9]{0,7}(?:[.-][A-Z0-9]{1,3})?|[0-9]{6}\.(?:SS|SZ)|CNY=X)$/;
export function normalizePrices(points,currency,asOf=new Date()){
 const days=new Map(),months={};
 for(const [date,price,adjusted] of points){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>asOf.toISOString().slice(0,10)||!(price>0))continue;
  days.set(date,{date,price,adjusted:adjusted>0?adjusted:price});
 }
 const sorted=[...days.values()].sort((a,b)=>a.date.localeCompare(b.date));
 if(sorted.length<2)throw Error('缺少有效报价');
 for(const p of sorted)months[p.date.slice(0,7)]=p.adjusted;
 const last=sorted.at(-1),prev=sorted.at(-2);
 return {currency,date:last.date,price:last.price,previous:prev.price,previousDate:prev.date,months};
}
export async function loadSeries(symbol,fetcher=fetch){
 if(!symbolPattern.test(symbol))throw Error('标识无效');
 const headers={'User-Agent':'Mozilla/5.0','Accept':'*/*'};
 if(/^F\d{6}$/.test(symbol)){
  const res=await fetcher('https://fund.eastmoney.com/pingzhongdata/'+symbol.slice(1)+'.js',{headers,signal:AbortSignal.timeout(9000)});
  if(!res.ok)throw Error('基金报价不可用');
  const text=await res.text(),items=JSON.parse(/var Data_netWorthTrend\s*=\s*(\[[^;]+\]);/.exec(text)?.[1]||'[]');
  let index=1;const points=items.map((p,i)=>{if(i&&Number.isFinite(+p.equityReturn))index*=1+Number(p.equityReturn)/100;return [new Date(p.x+8*3600000).toISOString().slice(0,10),p.y,index];});
  return normalizePrices(points,'CNY');
 }
 for(const host of ['query1','query2']){
  try{
   const res=await fetcher('https://'+host+'.finance.yahoo.com/v8/finance/chart/'+encodeURIComponent(symbol)+'?range=10y&interval=1d&events=div%2Csplits',{headers,signal:AbortSignal.timeout(13000)});
   if(!res.ok)continue;
   const r=(await res.json()).chart.result[0];if(r.meta.symbol.toUpperCase()!==symbol)continue;
   const off=r.meta.gmtoffset||0,q=r.indicators.quote[0].close,adj=r.indicators.adjclose?.[0]?.adjclose;
   return normalizePrices(r.timestamp.map((t,i)=>[new Date((t+off)*1000).toISOString().slice(0,10),q[i],adj?.[i]]),r.meta.currency);
  }catch{}
 }
 throw Error('行情未连接');
}
export async function historyResponse(url,ctx){
 const symbol=url.searchParams.get('symbol')||'';
 if(!symbolPattern.test(symbol))return Response.json({error:'标识无效'},{status:400});
 const key=new Request(url.origin+'/__mirror-series/v1/'+encodeURIComponent(symbol));const cache=globalThis.caches?.default;
 const hit=await cache?.match(key);if(hit)return hit;
 try{const series=await loadSeries(symbol),res=Response.json(series,{headers:{'Cache-Control':'public,max-age=3600'}});if(cache)await cache.put(key,res.clone());return res;}
 catch{return Response.json({error:'行情未连接'},{status:503});}
}
