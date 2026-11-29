import {active, base, budgetCategories, day, validDate} from './domain.js';
import {effectiveBudgets} from './funding.js';
import {accounting} from './accounting.js';
import {expenseScopeOf} from './planning.js';

const DAY = 86400000;
const iso = date => date.toISOString().slice(0, 10);
const utc = date => new Date(`${date}T00:00:00Z`);
const shiftDay = (date, n) => iso(new Date(+utc(date) + n * DAY));
const shiftMonth = (month, n) => iso(new Date(Date.UTC(+month.slice(0,4), +month.slice(5)-1+n, 1))).slice(0,7);
const endOfMonth = month => shiftDay(shiftMonth(month,1)+'-01',-1);
const total = values => values.reduce((n, x) => n+x, 0);
const mean = values => total(values)/values.length;
function median(values) {
  const sorted = [...values].sort((a,b)=>a-b), middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle-1]+sorted[middle])/2;
}
const clamp = (value,min,max) => Math.min(max,Math.max(min,value));
const signedSpend = tx => tx.type==='refund' ? -base(tx) : base(tx);

// A month with incomplete coverage is missing data. A covered month without spending is a zero observation.
export function buildHistory(rows, tx, current, coverageBooks) {
  const batches=active(rows,'importBatch');
  const books=new Set(coverageBooks ?? active(rows,'transaction').filter(t=>['expense','refund'].includes(t.type)).map(t=>t.bookId || 'unassigned'));
  if (!books.size) for (const b of batches) books.add(b.bookId);
  const datesByBook=new Map([...books].map(id=>[id,new Set()]));
  for (const b of batches) {
    const dates=datesByBook.get(b.bookId); if (!dates) continue;
    const excluded=new Set(b.partialDates||[]);
    for (let d=b.startDate;d<=b.endDate && d<current+'-01';d=shiftDay(d,1)) if (!excluded.has(d)) dates.add(d);
  }
  const daily=new Map();
  const expenses=tx.filter(t=>['expense','refund'].includes(t.type) && expenseScopeOf(t,tx)!=='oneoff');
  for (const t of expenses) daily.set(t.date,(daily.get(t.date)||0)+signedSpend(t));
  const months=[];
  for (let m='1900-01';books.size && m<current;m=shiftMonth(m,1)) {
    const days=[], end=endOfMonth(m); let complete=true;
    for(let d=m+'-01';d<=end;d=shiftDay(d,1)) {
      if (![...datesByBook.values()].every(dates=>dates.has(d))) {complete=false;break;}
      days.push({date:d,spend:daily.get(d)||0});
    }
    if(complete) months.push({month:m,amount:Math.max(0,total(days.map(d=>d.spend))),days});
  }
  return months;
}

const MODELS=['近六月中位数','近期趋势','同月季节与近期趋势'];
function estimate(history, target, method) {
  if (!history.length) return null;
  const last=history.at(-1).month, recent=history.slice(-6).map(v=>v.amount);
  const level=median(recent);
  if (!method || history.length<6) return Math.round(level);
  const horizon=Math.max(1,(+target.slice(0,4)-Number(last.slice(0,4)))*12+Number(target.slice(5))-Number(last.slice(5)));
  const recentLevel=median(recent.slice(-3)), priorLevel=median(recent.slice(0,3));
  const movement=clamp((recentLevel-priorLevel)/3,-level*.08,level*.08);
  const trend=Math.max(0,(level+recentLevel)/2 + movement*(1-Math.pow(.65,horizon))/.35);
  if (method===1) return Math.round(trend);
  // Estimate a month effect relative to its own historical level; shrink estimates with few years.
  const factors=[];
  for(let i=0;i<history.length;i++) {
    if(history[i].month.slice(5)!==target.slice(5))continue;
    const neighborhood=history.slice(Math.max(0,i-5),Math.min(history.length,i+6));
    const center=median(neighborhood.map(v=>v.amount));
    if(center>0 && neighborhood.length>=6) factors.push(clamp(history[i].amount/center,.4,2));
  }
  const factor=factors.length ? (total(factors)+1.5)/(factors.length+1.5) : 1;
  return Math.round(trend*factor);
}
function fit(history) {
  const errors=MODELS.map(()=>[]), baselineErrors=[],modelErrors=[];
  function choose(){
    if(errors[0].length<4)return history.length>=6 ? 2 : 0;
    const scores=errors.map(e=>mean(e.slice(-18)));
    return scores.indexOf(Math.min(...scores));
  }
  for(let i=6;i<history.length;i++) {
    const training=history.slice(0,i), actual=history[i], choice=choose();
    const foldErrors=MODELS.map((_,m)=>Math.abs(estimate(training,actual.month,m)-actual.amount));
    if(i>=history.length-12){baselineErrors.push(foldErrors[0]);modelErrors.push(foldErrors[choice]);}
    foldErrors.forEach((e,m)=>errors[m].push(e));
  }
  return {method:choose(),backtest:{months:modelErrors.length,modelMaeCents:modelErrors.length?Math.round(mean(modelErrors)):null,baselineMaeCents:baselineErrors.length?Math.round(mean(baselineErrors)):null}};
}

// Both forecast horizons choose regular-spending models on prior complete months.
export function regularSpendModel(history) {
  const {method}=fit(history);
  const repeated=history.some(h=>history.filter(x=>x.month.slice(5)===h.month.slice(5)).length>=2);
  const used=method===2&&!repeated?1:method;
  return {name: history.length?MODELS[used]:'缺少完整月份', method:used, estimateCents(target) {
    const repeats=history.filter(h=>h.month.slice(5)===target.slice(5)).length;
    return estimate(history,target,method===2&&repeats<2?1:method);
  }};
}

// Fit weekday and within-month timing to normalized spending, so one expensive month cannot dominate.
function dayPattern(history){
  const weekdays=Array.from({length:7},()=>[]), periods=Array.from({length:5},()=>[]);
  for(const month of history.slice(-18)){
    const positive=total(month.days.map(d=>Math.max(0,d.spend))); if (!positive) continue;
    for(const d of month.days){
      const relative=Math.max(0,d.spend)*month.days.length/positive;
      weekdays[utc(d.date).getUTCDay()].push(relative);
      periods[Math.min(4,Math.floor((Number(d.date.slice(8))-1)/7))].push(relative);
    }
  }
  const smooth=a=>clamp((total(a)+14)/(a.length+14),.4,2);
  return date=>smooth(weekdays[utc(date).getUTCDay()])*smooth(periods[Math.min(4,Math.floor((Number(date.slice(8))-1)/7))]);
}
function apportioned(cents,weights){
  if(cents===null)return weights.map(()=>null);
  const sum=total(weights);let cumulative=0,previous=0;
  return weights.map(w=>{cumulative+=w;const at=Math.round(cents*cumulative/sum),value=at-previous;previous=at;return value;});
}
export function anchorBalance(rows,today){
  const snapshots=active(rows,'assetSnapshot').filter(s=>s.date<=today && Number.isSafeInteger(s.netWorthCents)).sort((a,b)=>(a.asOfAt||a.date+'T23:59:59').localeCompare(b.asOfAt||b.date+'T23:59:59'));
  const snap=snapshots.at(-1), accounts=active(rows,'account');
  const holdings=active(rows,'investment').filter(h=>h.status!=='closed');
  const recentAssets=[...accounts,...holdings];
  // A mixed-date set cannot establish a newer consolidated valuation than a dated total snapshot.
  const date=recentAssets[0]?.asOf, aligned=accounts.length && recentAssets.every(r=>r.asOf===date && date<=today) && accounts.every(a=>a.balanceKnown!==false && Number.isSafeInteger(a.balanceCents));
  let cents,cutoff,source;
  if (snap && (!aligned || date<=snap.date)) {
    cents=snap.netWorthCents;cutoff=(snap.asOfAt||snap.date+'T23:59:59').slice(0,19);source='净资产快照';
  } else if(aligned) {
    cents=total(accounts.map(a=>Math.round(a.balanceCents*(a.fx||1))*(a.type==='debt'?-1:1)))+total(holdings.map(h=>Math.round(h.valueCents*(h.fx||1))));
    cutoff=date+'T23:59:59';source='同日账户与持仓估值';
  } else return null;
  const asOf=cutoff.slice(0,10);
  const raw=active(rows,'transaction').filter(t=>(t.occurredAt||t.date+'T23:59:59').slice(0,19)>cutoff && t.date===asOf);
  for(const t of raw) {if(t.type==='expense')cents-=base(t);else if(['refund','income'].includes(t.type))cents+=base(t);}
  return {date:asOf,asOf,balanceCents:cents,source};
}
function incomeCalendar(rows,tx,history,today,last,origin){
  const plans=active(rows,'fundingPlan'), current=today.slice(0,7);
  const recurring=tx.filter(t=>t.type==='income' && ['生活费','工资'].includes(t.category));
  const samples=history.slice(-12).map(v=>total(recurring.filter(t=>t.date.startsWith(v.month)).map(base)));
  const monthlyPlans=plans.filter(p=>p.period==='month').sort((a,b)=>b.key.localeCompare(a.key));
  const calendar=new Map();
  const offsets=recurring.filter(t=>t.date<current+'-01' && (t.originalDate || t.date).slice(0,7)>=shiftMonth(current,-12)).map(t=>(utc(t.originalDate||t.date)-utc(t.date.slice(0,7)+'-01'))/DAY);
  const payday=offsets.length?clamp(Math.round(median(offsets)),-5,27):0;
  for(let m=origin.slice(0,7);m<=shiftMonth(last.slice(0,7),1);m=shiftMonth(m,1)){
    const monthly=plans.find(p=>p.period==='month' && p.key===m);
    const annual=plans.find(p=>p.period==='year' && p.key===m.slice(0,4));
    const defaultPlan=monthlyPlans.find(p=>p.key<=current && p.key<=m);
    const n=monthly?.incomeCents ?? (annual ? Math.floor(annual.incomeCents/12)+(Number(m.slice(5))<=annual.incomeCents%12?1:0) : defaultPlan?.incomeCents) ?? (samples.length?Math.round(median(samples)):0);
    const received=total(recurring.filter(t=>t.date.startsWith(m) && (t.originalDate||t.date)<=today).map(base));
    const due=shiftDay(m+'-01',payday);
    if(due>origin && due<=last)calendar.set(due,Math.max(0,n-received));
  }
  return calendar;
}
// Keep grouped envelopes intact. When an explicit future envelope takes over only some
// categories, carry forward the historical share of the untouched categories once.
function envelopes(rows, month, baseMonth, shares) {
  const asOf=month<baseMonth?month:baseMonth;
  let previous=effectiveBudgets(rows,asOf);
  if(!previous.length){
    const latest=active(rows,'budget').filter(b=>!b.bookId && (b.period||'month')==='month' && b.month<=asOf).map(b=>b.month).sort().at(-1);
    if(latest)previous=effectiveBudgets(rows,latest);
  }
  const explicit=effectiveBudgets(rows,month);
  const names=new Set(explicit.map(b=>b.category)), assigned=new Set(explicit.flatMap(budgetCategories));
  const result=explicit.map(b=>({categories:budgetCategories(b),cap:b.amountCents}));
  for(const b of previous){
    if(names.has(b.category))continue;
    const all=budgetCategories(b), categories=all.filter(c=>!assigned.has(c));
    if(!categories.length)continue;
    const allShare=total(all.map(c=>shares.get(c)||0)), surviving=total(categories.map(c=>shares.get(c)||0));
    const fraction=allShare?surviving/allShare:categories.length/all.length;
    result.push({categories,cap:Math.round(b.amountCents*fraction)});
  }
  return result;
}
function categoryShares(tx, history) {
  const recent=new Set(history.slice(-12).map(v=>v.month)), sums=new Map();
  for(const t of tx)if(recent.has(t.date.slice(0,7)) && ['expense','refund'].includes(t.type) && expenseScopeOf(t,tx)!=='oneoff')
    sums.set(t.category,(sums.get(t.category)||0)+signedSpend(t));
  const sum=total([...sums.values()].map(x=>Math.max(0,x)));
  return new Map([...sums].map(([c,n])=>[c,sum?Math.max(0,n)/sum:0]));
}
function allBooksCovered(date,batches,books){
  return books.length>0 && books.every(id=>batches.some(b=>b.bookId===id && b.startDate<=date && date<=b.endDate && !b.partialDates?.includes(date)));
}
export function balanceForecast(rows,{today=day()}={}) {
  if(!validDate(today))throw Error('预测日期无效');
  const current=today.slice(0,7),lastMonth=shiftMonth(current,12),last=lastMonth+'-'+String(Math.min(Number(today.slice(8)),Number(endOfMonth(lastMonth).slice(8)))).padStart(2,'0');
  const asOfRows=rows.filter(r=>r.kind!=='transaction'||r.data.date<=today);
  const tx=active(accounting(asOfRows).rows,'transaction'), raw=active(asOfRows,'transaction');
  const history=buildHistory(asOfRows,tx,current), {method,backtest}=fit(history);
  const anchor=anchorBalance(asOfRows,today), historyMonths=history.map(h=>h.month);
  const result={anchor,points:[],months:[],backtest,model:history.length?MODELS[method]:'缺少完整月份',historyMonths,hasBudget:false};
  if(!anchor)return result;
  const shares=categoryShares(tx,history), bills=active(rows,'recurring');
  const earn=incomeCalendar(rows,tx,history,today,last,anchor.date), weight=dayPattern(history);
  const batches=active(rows,'importBatch'), books=[...new Set(raw.filter(t=>['expense','refund'].includes(t.type)).map(t=>t.bookId||'unassigned'))];
  const txByDay=new Map();for(const t of raw){if(t.date>anchor.date)txByDay.set(t.date,[...(txByDay.get(t.date)||[]),t]);}
  let currentBalance=anchor.balanceCents,budgetBalance=anchor.balanceCents;
  result.points.push({date:anchor.date,currentBalanceCents:currentBalance,budgetBalanceCents:budgetBalance,basis:'observed'});
  for(let m=anchor.date.slice(0,7);m<=lastMonth;m=shiftMonth(m,1)){
    const length=Number(endOfMonth(m).slice(8)), dates=Array.from({length},(_,i)=>m+'-'+String(i+1).padStart(2,'0'));
    const upcoming=dates.filter(d=>d>anchor.date);if(!upcoming.length)continue;
    const monthlyHabit=estimate(history,m,method), groups=envelopes(rows,m,current,shares),hasBudget=groups.length>0;
    const assigned=new Set(groups.flatMap(g=>g.categories));
    const categories=[...new Set([...shares.keys(),...bills.map(b=>b.category),...assigned])].sort();
    groups.push({categories:categories.filter(c=>!assigned.has(c)),cap:Infinity});
    // Always allocate the habitual line by the same categories, independent of budget group membership.
    const weights=dates.map(weight), historyCategories=[...shares.keys()].sort();
    const amounts=historyCategories.length && total([...shares.values()])>0
      ? apportioned(monthlyHabit,historyCategories.map(c=>shares.get(c))) : [];
    const fittedByCategory=new Map(historyCategories.map((c,i)=>[c,amounts[i]||0]));
    const dailyByCategory=new Map();
    for(const category of categories){
      const amountsByDay=Array(length).fill(0);
      for(const b of bills.filter(b=>b.category===category)) amountsByDay[Math.min(length,b.dueDay)-1]+=Math.round(b.amountCents*(b.fx||1));
      const discretionary=Math.max(0,(fittedByCategory.get(category)||0)-total(amountsByDay));
      dailyByCategory.set(category,apportioned(discretionary,weights).map((value,i)=>({discretionary:value,bill:amountsByDay[i]})));
    }
    for(const g of groups){
      g.costs=dates.map((_,i)=>({discretionary:total(g.categories.map(c=>dailyByCategory.get(c)[i].discretionary)),bill:total(g.categories.map(c=>dailyByCategory.get(c)[i].bill))}));
      const known=tx.filter(t=>t.date.startsWith(m) && t.date<=anchor.date && g.categories.includes(t.category) && ['expense','refund'].includes(t.type));
      g.remaining=Math.max(0,g.cap-total(known.map(signedSpend)));
      g.futureBills=total(upcoming.map(d=>g.costs[Number(d.slice(8))-1].bill));
    }
    const summary={month:m,currentSpendCents:0,budgetSpendCents:0,incomeCents:0};
    for(const date of upcoming){
      if(date>last)break;
      const known=txByDay.get(date)||[], observed=date<=today && allBooksCovered(date,batches,books);
      const actualSpend=total(known.filter(t=>['expense','refund'].includes(t.type)).map(signedSpend));
      const actualIncome=total(known.filter(t=>t.type==='income').map(base));
      const cashIn=observed?actualIncome:actualIncome+(earn.get(date)||0);
      const i=Number(date.slice(8))-1;
      const actualByCategory=new Map();
      for(const t of known.filter(t=>['expense','refund'].includes(t.type)))actualByCategory.set(t.category,(actualByCategory.get(t.category)||0)+signedSpend(t));
      let habit=total(categories.map(c=>Math.max(actualByCategory.get(c)||0,dailyByCategory.get(c)[i].discretionary+dailyByCategory.get(c)[i].bill))),budget=0;
      for(const g of groups){
        const {discretionary,bill}=g.costs[Number(date.slice(8))-1];g.futureBills-=bill;
        const actual=total(known.filter(t=>g.categories.includes(t.category)&&['expense','refund'].includes(t.type)).map(signedSpend));
        // Spread remaining discretionary room over the remaining expected purchases instead of exhausting it on day one.
        const remainingDemand=total(g.costs.slice(Number(date.slice(8))-1).map(c=>c.discretionary||0));
        const room=Math.max(0,g.remaining-g.futureBills-bill);
        const permitted=remainingDemand?Math.round((discretionary||0)*Math.min(1,room/remainingDemand)):0;
        const groupBudget=observed?actual:Math.max(actual,bill+permitted);
        g.remaining=Math.max(0,g.remaining-groupBudget);
        budget+=groupBudget;
      }
      if(observed){habit=actualSpend;budget=actualSpend;}else {
        // Costs that lack prior category samples still count if already observed in a partly recorded day.
        const uncategorized=total(known.filter(t=>!groups.some(g=>g.categories.includes(t.category))&&['expense','refund'].includes(t.type)).map(signedSpend));
        habit=monthlyHabit===null?null:habit+uncategorized;
        budget=hasBudget && monthlyHabit!==null?budget+uncategorized:null;
      }
      const add=(old,n)=>old===null||n===null?null:old+n;
      summary.incomeCents+=cashIn;summary.currentSpendCents=add(summary.currentSpendCents,habit);summary.budgetSpendCents=add(summary.budgetSpendCents,budget);
      currentBalance=add(currentBalance,habit===null?null:cashIn-habit);budgetBalance=add(budgetBalance,budget===null?null:cashIn-budget);
      result.points.push({date,currentBalanceCents:currentBalance,budgetBalanceCents:budgetBalance,basis:observed?'observed':date<=today?'estimated':'forecast'});
    }
    result.months.push({...summary,currentBalanceCents:currentBalance,budgetBalanceCents:budgetBalance});
    result.hasBudget ||= hasBudget;
  }
  return result;
}
