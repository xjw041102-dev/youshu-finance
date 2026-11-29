import {fundingBudget} from './funding.js';
import {LEDGER_START,active,base,books,bookOf,summarize,day,validDate,budgetPeriod,budgetKey,budgetCategories} from './domain.js';
export const categoryColors={"餐饮":["#ef8b32","#fff1e3"],"交通":["#779ab6","#eff3f6"],"购物":["#779ab6","#eff3f6"],"居住":["#b28a72","#f6eee8"],"学习":["#d2a23d","#fbf4e4"],"健康":["#cc9479","#fbefe9"],"医疗":["#cc9479","#fbefe9"],"娱乐":["#59a99d","#edf6f3"],"人情":["#e8aa70","#fff1e4"],"旅行":["#80aaa0","#edf5f2"],"订阅":["#59a99d","#edf6f3"],"其他":["#aaa197","#f2efeb"],"服务":["#d7775a","#fbeee8"],"酒店":["#b79c89","#f6f0eb"],"转账":["#b6ada4","#f3f0ec"],"待分类":["#948a80","#f3f0ec"],"工资":["#c46b3c","#fbefe6"],"生活费":["#d2a23d","#fbf4e4"],"兼职":["#59a99d","#edf6f3"],"奖金":["#ef8b32","#fff1e3"],"bonus":["#ef8b32","#fff1e3"],"利息":["#80aaa0","#edf5f2"],"其他收入":["#b28a72","#f6eee8"]};
export const colorOf=c=>categoryColors[c]||categoryColors.其他;
const utc=s=>new Date(s+'T00:00:00Z'),iso=d=>d.toISOString().slice(0,10);
export function dateRange(mode='month',anchor=day(),start=anchor,end=anchor){
 if(!validDate(anchor))throw Error('请选择有效日期');let a=utc(anchor),b=utc(anchor);
 if(mode==='year'){a.setUTCMonth(0,1);b.setUTCMonth(11,31);}else if(mode==='month'){a.setUTCDate(1);b.setUTCMonth(b.getUTCMonth()+1,0);}else if(mode==='week'){a.setUTCDate(a.getUTCDate()-(a.getUTCDay()+6)%7);b=new Date(a);b.setUTCDate(b.getUTCDate()+6);}else if(mode==='custom'){if(!validDate(start)||!validDate(end)||start>end)throw Error('结束日期不能早于开始日期');a=utc(start);b=utc(end);}
 if(mode==='all')return {start:LEDGER_START,end:day(),mode};
 if(iso(b)<LEDGER_START)throw Error('日期不能早于1900年');
 return {start:iso(a)<LEDGER_START?LEDGER_START:iso(a),end:iso(b),mode};
}
export function scopeSummary(rows,range,{bookId='',accountIds=[]}={}){
 const filtered=rows.filter(r=>r.kind!=='transaction'||(r.data.date>=range.start&&r.data.date<=range.end&&(!bookId||bookOf(r.data)===bookId)&&(!accountIds.length||accountIds.includes(r.data.accountId)||r.data.type==='transfer'&&accountIds.includes(r.data.toAccountId))));
 const s=summarize(filtered,'',bookId);const allRange=active(rows,'transaction').filter(t=>t.date>=range.start&&t.date<=range.end);
 s.byBook=books.map(([id,name])=>{const tx=allRange.filter(t=>bookOf(t)===id),income=tx.filter(t=>t.type==='income').reduce((a,t)=>a+base(t),0),spend=tx.reduce((a,t)=>a+(t.type==='expense'?base(t):t.type==='refund'?-base(t):0),0);return {id,name,count:tx.length,income,spend,net:income-spend};});
 // Budgets remain monthly; a custom range must not silently compare to a whole month's budget.
 const m=range.start.slice(0,7),fullMonth=dateRange('month',range.start),fullYear=dateRange('year',range.start);
 const period=range.start===fullYear.start&&range.end===fullYear.end?'year':range.start===fullMonth.start&&range.end===fullMonth.end?'month':null;s.budgets=period?fundingBudget(rows,period,period==='year'?range.start.slice(0,4):m,bookId).budgets:[];
 s.budgetTotal=s.budgets.reduce((a,b)=>a+b.amountCents,0);s.budgetSpend=s.budgets.reduce((a,b)=>a+budgetCategories(b).reduce((n,c)=>n+(s.byCategory[c]||0),0),0);s.budgetLeft=s.budgetTotal-s.budgetSpend;s.unbudgeted=Object.entries(s.byCategory).filter(([c])=>!s.budgets.some(b=>budgetCategories(b).includes(c))).reduce((a,[,v])=>a+v,0);return s;
}
export function accountMovement(t,id){if(t.type==='transfer'&&t.internalWithinAccount)return 0;const n=base(t);if(t.type==='transfer')return (t.toAccountId===id?n:0)-(t.accountId===id?n:0);return t.accountId===id?(t.type==='expense'?-n:n):0;}
export function balanceAt(rows,account,cutoff){
 if(account.balanceKnown===false||!Number.isSafeInteger(account.balanceCents))return null;
 const end=account.asOfAt?account.asOfAt.slice(0,19):account.asOf+'T23:59:59',at=cutoff.length===10?cutoff+'T23:59:59':cutoff;
 const tx=active(rows,'transaction');let value=Math.round(account.balanceCents*(account.fx||1))*(account.type==='debt'?-1:1);
 for(const t of tx){const time=(t.occurredAt||t.date+'T23:59:59').slice(0,19);if(time>at&&time<=end)value-=accountMovement(t,account.id);if(time>end&&time<=at)value+=accountMovement(t,account.id);}return value;
}
export function trendData(rows,range,{metric='expense',bookId='',accountIds=[]}={}){
 const all=active(rows,'transaction');const tx=all.filter(t=>t.date>=range.start&&t.date<=range.end&&(!bookId||bookOf(t)===bookId)&&(!accountIds.length||accountIds.includes(t.accountId)||t.type==='transfer'&&accountIds.includes(t.toAccountId)));
 const span=(utc(range.end)-utc(range.start))/86400000+1,unit=span===1?'hour':span>93?'month':'day',points=[];
 let accounts=active(rows,'account').filter(a=>(!bookId||a.bookId===bookId)&&(!accountIds.length||accountIds.includes(a.id)));
 const today=day();const maxDate=range.end<today?range.end:today;
 if(range.start>maxDate)return {points,unit,metric,unknown:metric==='balance',partial:true};
 let cursor=utc(range.start);
 while(iso(cursor)<=maxDate){const date=iso(cursor);if(unit==='hour'){
  for(let h=0;h<24;h++){const cutoff=date+'T'+String(h).padStart(2,'0')+':59:59';const list=tx.filter(t=>t.date===date&&(t.occurredAt?Number(t.occurredAt.slice(11,13))===h:h===23));points.push({date:cutoff,label:String(h).padStart(2,'0')+':00',tx:list});}break;
 }else if(unit==='month'){const last=new Date(cursor);last.setUTCMonth(last.getUTCMonth()+1,0);const end=[iso(last),maxDate].sort()[0];points.push({date:end,label:date.slice(0,7),tx:tx.filter(t=>t.date>=date&&t.date<=end)});cursor.setUTCMonth(cursor.getUTCMonth()+1,1);
 }else{points.push({date,label:date.slice(5),tx:tx.filter(t=>t.date===date)});cursor.setUTCDate(cursor.getUTCDate()+1);}}
 for(const p of points){p.count=p.tx.length;if(metric==='balance'){const values=accounts.map(a=>balanceAt(rows,a,p.date));p.value=!values.length||values.some(v=>v===null)?null:values.reduce((a,b)=>a+b,0);}else p.value=p.tx.reduce((n,t)=>n+(metric==='income'?(t.type==='income'?base(t):0):metric==='net'?(t.type==='income'||t.type==='refund'?base(t):t.type==='expense'?-base(t):0):metric==='expense'?(t.type==='expense'?base(t):0):(t.type==='expense'?base(t):t.type==='refund'?-base(t):0)),0);delete p.tx;}
 return {points,unit,metric,unknown:metric==='balance'&&points.some(p=>p.value===null),partial:true};
}
