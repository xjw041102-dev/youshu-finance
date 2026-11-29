import {active,base,bookOf,budgetCategories,day} from './domain.js';
import {effectiveBudgets} from './funding.js';
import {accounting} from './accounting.js';
import {expenseScopeOf} from './planning.js';
const addMonth=(m,n)=>new Date(Date.UTC(Number(m.slice(0,4)),Number(m.slice(5,7))-1+n,1)).toISOString().slice(0,7);
const monthEnd=m=>new Date(Date.UTC(Number(m.slice(0,4)),Number(m.slice(5,7)),0)).toISOString().slice(0,10);
const median=xs=>{const s=[...xs].sort((a,b)=>a-b),n=s.length;return n?Math.round(n%2?s[n>>1]:(s[n/2-1]+s[n/2])/2):0;};
function covered(batches,m,bookIds){
  if(!bookIds.length)return false;
  const end=Number(monthEnd(m).slice(8));
  return bookIds.every(book=>Array.from({length:end},(_,i)=>m+'-'+String(i+1).padStart(2,'0')).every(d=>batches.some(b=>b.bookId===book&&b.startDate<=d&&b.endDate>=d&&!b.partialDates?.includes(d))));
}
// Allocate grouped budgets once, preserving integer totals and explicit future overrides.
function distribute(b,history){
  const cs=budgetCategories(b),weights=cs.map(c=>history[c]||0),sum=weights.reduce((a,b)=>a+b,0);
  const values=weights.map(w=>Math.floor(b.amountCents*(sum?w/sum:1/cs.length)));
  let left=b.amountCents-values.reduce((a,b)=>a+b,0);for(let i=0;left>0;i++,left--)values[i%values.length]++;
  return cs.map((category,i)=>({category,amount:values[i]}));
}
export function forecast(rows,{today=day(),bookId=''}={}){
  const m=today.slice(0,7),derived=accounting(rows),tx=active(derived.rows,'transaction').filter(t=>!bookId||bookOf(t)===bookId),batches=active(rows,'importBatch');
  const spendingBooks=active(rows,'transaction').filter(t=>['expense','refund'].includes(t.type)).map(bookOf);
  const books=bookId?[bookId]:[...new Set(spendingBooks.length?spendingBooks:batches.map(b=>b.bookId))];
  const historyMonths=Array.from({length:6},(_,i)=>addMonth(m,i-6)).filter(mm=>covered(batches,mm,books));
  const regular=tx.filter(t=>['expense','refund'].includes(t.type)&&expenseScopeOf(t,tx)!=='oneoff'&&historyMonths.includes(t.date.slice(0,7)));
  const cats=new Set(regular.map(t=>t.category)),history={};
  for(const c of cats)history[c]=median(historyMonths.map(mm=>Math.max(0,regular.filter(t=>t.category===c&&t.date.startsWith(mm)).reduce((s,t)=>s+(t.type==='refund'?-1:1)*base(t),0))));
  const recurring=active(rows,'recurring').filter(r=>!bookId||bookOf(r)===bookId),scheduled={};
  for(const r of recurring)scheduled[r.category]=(scheduled[r.category]||0)+Math.round(r.amountCents*(r.fx||1));
  // A known bill alone cannot establish the full cost of an ordinary month.
  const hasHistory=historyMonths.length>0;
  const trendByCategory=new Map();
  for(const category of new Set([...Object.keys(history),...Object.keys(scheduled)])){
    trendByCategory.set(category,Math.max(history[category]||0,scheduled[category]||0));
  }
  const actualTrendMonthlyCents=hasHistory?[...trendByCategory.values()].reduce((sum,cents)=>sum+cents,0):null;
  const baseline=effectiveBudgets(rows,m,bookId);
  const months=Array.from({length:12},(_,i)=>{
    const mm=addMonth(m,i+1),explicit=effectiveBudgets(rows,mm,bookId),plan={},sources={};
    for(const b of baseline)for(const v of distribute(b,history)){plan[v.category]=v.amount;sources[v.category]='沿用当前预算';}
    for(const b of explicit)for(const v of distribute(b,history)){plan[v.category]=v.amount;sources[v.category]='该月预算';}
    const names=[...new Set([...Object.keys(plan),...Object.keys(history),...Object.keys(scheduled)])];
    const categories=names.map(category=>{
      const hasPlan=Object.hasOwn(plan,category),baseline=hasPlan?plan[category]:history[category]||0,bills=scheduled[category]||0;
      const actualTrendCents=hasHistory?(trendByCategory.get(category)||0):null;
      return {category,actualTrendCents,amountCents:Math.max(baseline,bills),baselineCents:baseline,scheduledCents:bills,source:bills>baseline?'周期账单':hasPlan?sources[category]:'历史中位数'};
    });
    return {month:mm,categories,hasBudget:baseline.length>0||explicit.length>0,actualTrendCents:actualTrendMonthlyCents,totalCents:categories.reduce((n,c)=>n+c.amountCents,0)};
  });
  const categoryNames=new Set(months.flatMap(month=>month.categories.map(item=>item.category)));
  const categories=[...categoryNames].map(category=>({
    category,
    amountCents:months.reduce((sum,month)=>sum+(month.categories.find(item=>item.category===category)?.amountCents||0),0),
    actualTrendCents:hasHistory?(trendByCategory.get(category)||0)*months.length:null
  })).filter(c=>c.amountCents>0||c.actualTrendCents>0).sort((a,b)=>b.amountCents-a.amountCents);
  const totalCents=months.reduce((n,m)=>n+m.totalCents,0);
  return {
    months,categories,totalCents,monthlyCents:Math.round(totalCents/12),
    actualTrendMonthlyCents,actualTrendTotalCents:hasHistory?actualTrendMonthlyCents*months.length:null,
    historyMonths,pendingCount:derived.pending.filter(t=>!bookId||bookOf(t)===bookId).length,
    hasPlan:months.some(month=>month.hasBudget),hasSchedules:recurring.length>0
  };
}
