import {active,base} from './domain.js';
import {buildHistory} from './balance-forecast.js';
import {monthlyExpensePlan,monthlyIncomePlan,incomeMonth,netExpense,endOfMonth} from './ledger-model.js';
import {targets,quoteSymbol,targetOf,holdingTag} from './investment-rules.js';
export const scenarioNames=['当前习惯及投资','按预算收支','按预算投资','按预算收支且按预算投资'];
const average=a=>a.length?a.reduce((a,b)=>a+b,0)/a.length:0;
const move=(m,offset)=>new Date(Date.UTC(+m.slice(0,4),+m.slice(5)-1+offset,1)).toISOString().slice(0,7);
const shiftDay=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+86400000*n).toISOString().slice(0,10);
function anniversary(start,n){const m=move(start.slice(0,7),n);return m+'-'+String(Math.min(+start.slice(8),+endOfMonth(m).slice(8))).padStart(2,'0');}
export function seasonalMean(values){
 if(!values.length)return null;
 let rest=1,sum=0;
 for(const v of values){const weight=rest*.618;sum+=weight*v;rest-=weight;}
 return sum+rest*average(values);
}
export function makePortfolio(rows,series={}){
 const accounts=active(rows,'account'),all=active(rows,'investment'),positions=all.filter(p=>p.status!=='closed');
 const investAccounts=new Set(accounts.filter(a=>a.bookId==='alipay'||a.type==='investment').map(a=>a.id));
 const holdings=positions.filter(p=>investAccounts.has(p.accountId)&&!(/余额宝/.test(p.name)));
 const fx=series['CNY=X']?.price;
 const allValues=holdings.map(p=>{
  const symbol=quoteSymbol(p),q=series[symbol],currency=p.currency||'CNY',rate=currency==='USD'?(fx||p.fx):p.fx||1;
  // Preserve old snapshots when quantity is not known or the quote predates the snapshot.
  const mark=q&&q.currency===currency&&q.date>=p.asOf&&p.quantity>0;
  const value=mark?Math.round(q.price*p.quantity*rate*100):Math.round(p.valueCents*rate);
  const previousFx=currency==='USD'?(series['CNY=X']?.previous||rate):rate;
  const gain=mark&&!q.unavailable&&(!p.quantitySince||p.quantitySince<q.date)?Math.round((q.price*rate-q.previous*previousFx)*p.quantity*100):null;
  return {...p,symbolKey:symbol,target:targetOf(p)?.symbol||'',tag:holdingTag(p),value,gain,quote:q};
 });
 const cash=accounts.filter(a=>a.type==='investment'&&a.bookId!=='alipay'&&a.balanceKnown!==false).reduce((n,a)=>n+Math.round(a.balanceCents*(a.fx||1)),0);
 const bySymbol=new Map();for(const p of allValues){const k=p.symbolKey||'unpriced:'+p.id;bySymbol.set(k,(bySymbol.get(k)||0)+p.value);}
 bySymbol.set('cash',cash);
 const invested=cash+allValues.reduce((s,p)=>s+p.value,0);
 const outside=accounts.filter(a=>!(a.type==='investment'&&a.bookId!=='alipay')&&a.balanceKnown!==false).reduce((n,a)=>n+(a.type==='debt'?-1:1)*Math.round(a.balanceCents*(a.fx||1)),0)+positions.filter(p=>!holdings.some(h=>p.id===h.id)).reduce((n,p)=>n+Math.round(p.valueCents*(p.fx||1)),0);
 const openingInvested=cash+holdings.reduce((n,h)=>n+Math.round(h.valueCents*(h.fx||1)),0);
 return {openingInvested,positions:allValues,closed:all.filter(p=>p.status==='closed'),cash,invested,outside,total:outside+invested,bySymbol,fx,known:accounts.length>0&&accounts.every(a=>a.balanceKnown!==false)};
}
function calendarHistory(rows,now){
 const all=active(rows,'transaction'),books=[...new Set(active(rows,'importBatch').map(b=>b.bookId))];
 const history=buildHistory(rows,[],now.slice(0,7),books).map(x=>({m:x.month,days:x.days.length,income:0,spend:0,incDays:Array(x.days.length).fill(0),outDays:Array(x.days.length).fill(0)}));
 const buckets=new Map(history.map(h=>[h.m,h]));
 for(const t of all){
  const m=t.type==='income'?incomeMonth(t):t.date.slice(0,7),h=buckets.get(m);if(!h)continue;
  const i=m===t.date.slice(0,7)?Number(t.date.slice(8))-1:0;
  if(t.type==='income'){h.income+=base(t);h.incDays[i]+=base(t);}
  else{const v=netExpense(t);h.spend+=v;h.outDays[i]+=v;}
 }
 return history.reverse();
}
function monthShape(history,m){
 const same=history.filter(h=>h.m.slice(5)===m.slice(5));const data=same.length?same:history;
 const days=+endOfMonth(m).slice(8);
 function spread(key,totalKey){
  // Map the proportional boundaries of each historic calendar day onto this month's days.
  const weights=Array.from({length:days},(_,i)=>seasonalMean(data.map(h=>{
   const lo=i*h.days/days,hi=(i+1)*h.days/days;let amount=0;
   for(let j=Math.floor(lo);j<Math.ceil(hi)&&j<h.days;j++)amount+=Math.max(0,Math.min(j+1,hi)-Math.max(j,lo))*h[key][j];
   return amount;
  }))||0);
  const total=seasonalMean(data.map(h=>h[totalKey]))||0;
  return {total,weights:weights.map(v=>total?v/total:1/days)};
 }
 return {income:spread('incDays','income'),expense:spread('outDays','spend')};
}
export function monthlyReturns(series,symbol,current){
 const q=series[symbol];if(!q)return {};
 const result={},fx=series['CNY=X']?.months||{};
 for(const [m,end] of Object.entries(q.months)){const prev=move(m,-1),start=q.months[prev];if(m>=current||!start)continue;
  if(q.currency==='USD'&&(!fx[m]||!fx[prev]))continue;
  result[m]=end/start*(q.currency==='USD'?fx[m]/fx[prev]:1)-1;
 }return result;
}
export function forecastScenarios(rows,portfolio,series,now,horizon=120){
 const history=calendarHistory(rows,now),start=now.slice(0,7),finish=anniversary(now,horizon);
 if(!history.length||!portfolio.known)return null;
 const original=Object.fromEntries([...portfolio.bySymbol].map(([k,v])=>[k,portfolio.invested?v/portfolio.invested:0]));
 if(!portfolio.invested)original.cash=1;
 const target=targets.length?Object.fromEntries(targets.map(t=>[t.symbol,t.weight/100])):original;
 const symbols=[...new Set([...Object.keys(original),...Object.keys(target)])],returns={},seasonal={},missing=[];
 for(const sym of symbols){
  returns[sym]=monthlyReturns(series,sym,start);
  seasonal[sym]=Array.from({length:12},(_,i)=>average(Object.entries(returns[sym]).filter(([m])=>+m.slice(5)===i+1).map(([,v])=>v)));
  if(sym!=='cash'&&!Object.keys(returns[sym]).length)missing.push(sym);
 }
 const points=scenarioNames.map(()=>[{date:now,value:portfolio.outside+(portfolio.openingInvested??portfolio.invested),change:0,flow:0,pnl:0}]);
 const states=scenarioNames.map((_,i)=>{const w=i>=2?target:original;return {weights:w,assets:Object.fromEntries(Object.entries(w).map(([s,v])=>[s,(portfolio.openingInvested??portfolio.invested)*v])),outside:portfolio.outside,flow:0,pnl:0};});
 const ends=new Set();
 if(horizon===12){for(let d=shiftDay(now,7);d<finish;d=shiftDay(d,7))ends.add(d);}
 else for(let i=1;i<=horizon;i++)ends.add(anniversary(now,i));
 ends.add(finish);
 const quarters=new Set(Array.from({length:Math.floor(horizon/3)},(_,i)=>anniversary(now,3*(i+1))));
 let last='',shape,plan,daily;
 for(let date=shiftDay(now,1);date<=finish;date=shiftDay(date,1)){
  const m=date.slice(0,7),i=+date.slice(8)-1;
  if(m!==last){
   last=m;shape=monthShape(history,m);plan=monthlyIncomePlan(rows,m);
   const count=+endOfMonth(m).slice(8);daily={};
   for(const sym of symbols){
    const analog=move(m,-120),mean=seasonal[sym][+m.slice(5)-1],rate=horizon===12?mean:returns[sym][analog]??mean;
    daily[sym]=Math.pow(1+rate,1/count)-1;
   }
  }
  states.forEach((s,index)=>{
   let pnl=0;for(const [k,v] of Object.entries(s.assets)){const gain=v*daily[k];s.assets[k]+=gain;pnl+=gain;}
   const cashflow=shape.income.weights[i]*(index%2?plan:shape.income.total)-shape.expense.weights[i]*(index%2?monthlyExpensePlan(rows,m):shape.expense.total);
   s.pnl+=pnl;s.flow+=cashflow;s.outside+=cashflow;
   // Apply the 80% allocation to each period's net surplus, not every incoming payment.
   if(s.outside<0){
    const invested=Object.values(s.assets).reduce((a,b)=>a+b,0),sale=Math.min(-s.outside,invested);
    for(const k of Object.keys(s.assets))s.assets[k]*=invested?1-sale/invested:0;s.outside+=sale;
   }
   if(ends.has(date)){
    const buy=Math.min(Math.max(0,s.flow)*.8,Math.max(0,s.outside));s.outside-=buy;
    for(const [k,w] of Object.entries(s.weights))s.assets[k]=(s.assets[k]||0)+buy*w;
   }
   if(index>=2&&quarters.has(date)){const total=Object.values(s.assets).reduce((a,b)=>a+b,0);for(const [k,w] of Object.entries(target))s.assets[k]=total*w;}
   if(ends.has(date)){points[index].push({date,value:Math.round(s.outside+Object.values(s.assets).reduce((a,b)=>a+b,0)),change:Math.round(s.flow+s.pnl),flow:Math.round(s.flow),pnl:Math.round(s.pnl)});s.flow=0;s.pnl=0;}
  });
 }
 return {points,missing};
}
