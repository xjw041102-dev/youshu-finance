import {fundingBudget} from './funding.js';
import {active, base, bookOf, day} from './domain.js';
import {accounting} from './accounting.js';
import {natureOf, expenseScopeOf} from './planning.js';
import {buildHistory, regularSpendModel} from './balance-forecast.js';

const HORIZON=120, PATHS=256;
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:0;
const limit=(x,min,max)=>Math.max(min,Math.min(max,x));
const monthNumber=m=>12*Number(m.slice(0,4))+Number(m.slice(5,7))-1;
const move=(m,n)=>new Date(Date.UTC(+m.slice(0,4),+m.slice(5,7)-1+n,1)).toISOString().slice(0,7);
const lengthOf=m=>new Date(Date.UTC(+m.slice(0,4),+m.slice(5,7),0)).getUTCDate();
const isIncome=t=>t.type==='income'&&['earned_income','living_allowance'].includes(natureOf(t));
const isSpend=t=>t.type==='expense'||t.type==='refund';
const spend=t=>(t.type==='refund'?-1:1)*base(t)/100;
const percentile=(a,q)=>{const k=q*(a.length-1),i=Math.floor(k);return a[i]+(k-i)*(a[Math.min(i+1,a.length-1)]-a[i]);};
const sorted=a=>a.slice().sort((a,b)=>a-b);

function rawFit(months) {
  const ordered=months.slice().sort((a,b)=>a.month.localeCompare(b.month));
  const core=regularSpendModel(ordered.map(x=>({month:x.month,amount:Math.round(Math.max(0,x.regular)*100)})));
  const last=ordered.at(-1)?.month;
  const library=ordered.filter(x=>monthNumber(last)-monthNumber(x.month)<24);
  const recent=ordered.slice(-6), incomeAverage=mean(library.map(x=>x.income));
  const regularAverage=mean(library.map(x=>Math.max(0,x.regular)));
  // Remove the calendar component before resampling the historical residual, so a high-spend season is counted once.
  const forward=last?Array.from({length:12},(_,i)=>core.estimateCents(move(last,i+1))/100):[];
  const center=mean(forward), factors=new Map(forward.map((value,i)=>[move(last,i+1).slice(5),center>0?value/center:1]));
  const raw=library.map(x=>Math.max(0,x.regular)/(factors.get(x.month.slice(5))||1));
  const rawMean=mean(raw), oneOffAverage=mean(library.map(x=>x.oneOff));
  const donors=library.map((x,i)=>({month:x.month,incomeWeight:incomeAverage>0?x.income/incomeAverage:1,
    regularWeight:rawMean>0?raw[i]/rawMean:1,unadjustedRegularWeight:regularAverage>0?Math.max(0,x.regular)/regularAverage:1,oneOff:x.oneOff}));
  return {months:ordered,count:ordered.length,sampleCount:library.length,model:core.name,monthlyModel:core.name,centerMethod:'monthly',method:core.method,donors,
    referenceIncome:mean(recent.map(x=>x.income)),referenceSpend:Math.max(0,mean(recent.map(x=>x.spending))),
    regularAverage,regularCenter:center,oneOffAverage,estimateRegular:target=>core.estimateCents(target)/100,
    nowcast:null,backtest:{months:0,modelMae:null,baselineMae:null}};
}

function monthOptions(history,target,values) {
  const income=Number(values.income),spending=Number(values.spending);
  if(!history||history.sampleCount<6)return [{income,spending}];
  const h=history;
  const now=h.nowcast,age=now?monthNumber(target)-monthNumber(now.asOf.slice(0,7)):Infinity;
  const decay=age>=0?Math.pow(.55,Math.max(0,age-1)):0;
  const incomeFactor=1+(now?.incomeChange||0)*decay;
  const regularFactor=1+(now?.regularChange||0)*decay;
  // Keep the user's monthly value as the level. The coming year's regular-spending forecast supplies its calendar shape.
  const useRaw=h.centerMethod==='average'||h.regularCenter<=0;
  const normalRegular=useRaw?h.regularAverage:h.regularCenter;
  const regular=(useRaw?normalRegular:Math.max(0,h.estimateRegular(target)))*regularFactor;
  const typical=normalRegular+h.oneOffAverage;
  const goal=typical>0?spending*Math.max(0,regular+h.oneOffAverage)/typical:spending;
  const amounts=h.donors.map(d=>Math.max(0,regular*(useRaw?d.unadjustedRegularWeight:d.regularWeight)+d.oneOff));
  const observed=mean(amounts);
  return h.donors.map((d,i)=>({income:income*d.incomeWeight*incomeFactor,
    spending:observed>0?goal*amounts[i]/observed:goal}));

}

export function expectedWealthMonth(history,target,values) {
  const options=monthOptions(history,target,values);
  const net=sorted(options.map(d=>d.income-d.spending));
  const income=mean(options.map(d=>d.income)),spending=mean(options.map(d=>d.spending));
  return {income,spending,net:income-spending,lowNet:percentile(net,.1),highNet:percentile(net,.9)};
}

// Choose a more complex centre only where its prior error advantage exceeds one paired standard error.
function chooseCentre(folds) {
  const recent=folds.slice(-12);
  if(recent.length<6)return 'average';
  const delta=recent.map(d=>d.flatError-d.monthlyError), gain=mean(delta);
  const variance=delta.reduce((s,x)=>s+(x-gain)**2,0)/(delta.length-1);
  return gain>Math.max(.005,Math.sqrt(variance/delta.length))?'monthly':'average';
}

export function fitWealthMonths(months) {
  const ordered=months.slice().sort((a,b)=>a.month.localeCompare(b.month));
  const befores=[];
  for(let i=6;i<ordered.length;i++){
    const test=ordered[i];
    if(move(ordered[i-1].month,1)!==test.month)continue;
    const model=rawFit(ordered.slice(0,i));
    if(model.sampleCount<6)continue;
    const levels={income:model.referenceIncome,spending:model.referenceSpend};
    const candidate=expectedWealthMonth(model,test.month,levels);
    const flatError=Math.abs(levels.spending-test.spending);
    const monthlyError=Math.abs(candidate.spending-test.spending);
    const used=chooseCentre(befores);
    befores.push({flatError,monthlyError,chosenError:used==='monthly'?monthlyError:flatError});
  }
  const fitted=rawFit(ordered);
  fitted.centerMethod=chooseCentre(befores);
  fitted.model=fitted.centerMethod==='average'?'近六月平均净消费':fitted.monthlyModel;
  const window=befores.slice(-12);
  fitted.backtest={months:window.length,modelMae:window.length?mean(window.map(f=>f.chosenError)):null,
    baselineMae:window.length?mean(window.map(f=>f.flatError)):null};
  return fitted;
}

// Only compare confirmed days to full-day history. On incomplete days the entries already observed are lower bounds.
function currentPace(tx,books,batches,months,today) {
  const m=today.slice(0,7),lastDay=Number(today.slice(8));
  const days=Array.from({length:lastDay},(_,i)=>m+'-'+String(i+1).padStart(2,'0'));
  const baselineMonths=months.slice(-12);
  const histories=new Set(baselineMonths.map(x=>x.month));
  const incomeByDate=new Map(), regularByDate=new Map();
  for(const t of tx){
    if(t.date>today||(!histories.has(t.date.slice(0,7))&&!t.date.startsWith(m)))continue;
    let map,value;
    if(isIncome(t)){map=incomeByDate;value=base(t)/100;}
    else if(isSpend(t)&&expenseScopeOf(t,tx)!=='oneoff'){map=regularByDate;value=spend(t);}
    else continue;
    map.set(t.date,(map.get(t.date)||0)+value);
  }
  const complete=new Set(days.filter(d=>books.length&&books.every(book=>batches.some(b=>b.bookId===book&&b.startDate<=d&&d<=b.endDate&&!b.partialDates?.includes(d)))));
  const observedDays=days.filter(d=>complete.has(d)||incomeByDate.has(d)||regularByDate.has(d)).length;
  function innovation(map) {
    const expected=Array.from({length:31},(_,i)=>mean(baselineMonths.filter(x=>lengthOf(x.month)>=i+1)
      .map(x=>map.get(x.month+'-'+String(i+1).padStart(2,'0'))||0)));
    const full=expected.slice(0,lengthOf(m)).reduce((s,x)=>s+x,0);
    if(!full||baselineMonths.length<3)return 0;
    let diff=0;
    for(const d of days){
      if(!complete.has(d)&&!map.has(d))continue;
      const delta=(map.get(d)||0)-expected[Number(d.slice(8))-1];
      diff+=complete.has(d)?delta:Math.max(0,delta);
    }
    // A partly observed month is a temporary signal, not a permanent level shift.
    return limit(diff/full,-1,1)*.5;
  }
  return {asOf:today,coveredDays:complete.size,observedDays,regularChange:innovation(regularByDate),incomeChange:innovation(incomeByDate)};
}

export function wealthModelHistory(rows,derived,today=day()){
  const current=today.slice(0,7);
  // As-of replay must not bring later refunds or recategorized transfer candidates back into the training set.
  const rawRows=rows.filter(r=>r.kind!=='transaction'||r.data.date<=today);
  const accountingView=rawRows.length===rows.length&&derived?derived:accounting(rawRows);
  const tx=active(accountingView.rows,'transaction').filter(t=>t.date<=today);
  const raw=active(rawRows,'transaction'),batches=active(rows,'importBatch');
  const books=[...new Set(raw.filter(t=>isIncome(t)||isSpend(t)).map(bookOf))];
  if(!books.length)books.push(...new Set(batches.map(b=>b.bookId)));
  const complete=buildHistory(rawRows,tx,current,books);
  const byMonth=new Map(complete.map(h=>[h.month,{month:h.month,income:0,regular:0,oneOff:0,spending:0}]));
  for(const t of tx){
    const sample=byMonth.get(t.date.slice(0,7));if(!sample)continue;
    if(isIncome(t))sample.income+=base(t)/100;
    if(isSpend(t)){
      const v=spend(t); sample.spending+=v;
      if(expenseScopeOf(t,tx)==='oneoff')sample.oneOff+=v;else sample.regular+=v;
    }
  }
  const months=[...byMonth.values()];
  const fit=fitWealthMonths(months);
  fit.nowcast=currentPace(tx,books,batches,months,today);
  return fit;
}

// The funding page resolves monthly overrides, annual envelopes and investment-goal dates.
export function projectionBudgetPlan(rows,today){
  const records=rows.filter(r=>['budget','goal','fundingPlan'].includes(r.kind));
  const start=today.slice(0,7);
  const past=active(records,'budget').filter(b=>!b.bookId).map(b=>b.period==='year'?b.year+'-12':b.month)
    .filter(m=>m&&m<start).sort().at(-1);
  let lastExpense=past?fundingBudget(records,'month',past).expensePlan/100:null;
  const months=[];
  for(let i=0;i<=HORIZON;i++){
    const month=move(start,i),plan=fundingBudget(records,'month',month);
    if(plan.budgets.length)lastExpense=plan.expensePlan/100;
    months.push({month,expense:lastExpense,investment:plan.investmentPlan/100});
  }
  const dayOfMonth=Number(today.slice(8));
  const steps=months.slice(1).map((next,i)=>{
    const prev=months[i], a=lengthOf(prev.month)-Math.min(dayOfMonth,lengthOf(prev.month));
    const b=Math.min(dayOfMonth,lengthOf(next.month));
    const amount=key=> (a>0&&prev[key]===null||b>0&&next[key]===null)?null:
      Math.round(100*(a*prev[key]+b*next[key])/(a+b))/100;
    return {expense:amount('expense'),investment:amount('investment')};
  });
  return {current:months[0],steps};
}

const limits={opening:[-1e11,1e11],income:[0,1e9],spending:[0,1e9],cut:[0,100],annualReturn:[-99,100],incomeGrowth:[-99,100],spendGrowth:[-99,100]};
function valid(values){
  return values&&Object.entries(limits).every(([key,[min,max]])=>{
    const v=values[key];return v!==null&&v!==undefined&&String(v).trim()!==''&&Number.isFinite(Number(v))&&v>=min&&v<=max;
  });
}
function generator(){
  let state=0x62ec3291;
  return ()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296;};
}
export function simulateWealth(values,startMonth=day().slice(0,7),history=null,plan=null){
  if(plan)values={...values,cut:0};
  if(!valid(values))return null;
  const v=Object.fromEntries(Object.entries(limits).map(([k])=>[k,Number(values[k])]));
  const rate=Math.expm1(Math.log1p(v.annualReturn/100)/12), random=generator();
  const inputs=Array.from({length:HORIZON},(_,i)=>{
    const year=Math.floor(i/12),month=move(startMonth,i+1);
    const options=monthOptions(history,month,{income:v.income*(1+v.incomeGrowth/100)**year,spending:v.spending*(1+v.spendGrowth/100)**year});
    return {month,options};
  });
  const hasVariation=inputs.some(({options})=>options.some(o=>Math.abs(o.income-options[0].income)>.005||Math.abs(o.spending-options[0].spending)>.005));
  const simulations=hasVariation?PATHS:1, size=inputs[0].options.length;
  const paths=[];
  // Use short blocks of actual adjacent months, preserving the income/spending pair and some serial dependence.
  const starts=hasVariation?history.donors.flatMap((d,i)=>i===0||move(history.donors[i-1].month,1)!==d.month?[i]:[]):[];
  for(let s=0;s<simulations;s++){
    let current=v.opening,improved=current,donor=0;
    let invested=0, assets=0;
    const path=[{month:startMonth,current,improved,invested:current,income:0,spending:0,planned:0,paid:0}];
    for(let i=0;i<HORIZON;i++){
      if(hasVariation){
        if(!i||random()<.5)donor=Math.floor(random()*size);
        else if(donor+1<size&&move(history.donors[donor].month,1)===history.donors[donor+1].month)donor++;
        else donor=starts[Math.floor(random()*starts.length)];
      }
      const {income,spending}=inputs[i].options[donor];
      if(plan){
        const step=plan.steps[i];
        current+=income-spending;
        const planned=step.investment,expense=step.expense;
        if(expense===null||improved===null){
          improved=null;invested=null;
          path.push({month:inputs[i].month,current,improved,invested,planned,expense,paid:null,income,spending});
          continue;
        }
        const surplus=income-expense;
        improved+=surplus;
        const previousTotal=path[i].invested;
        const gain=assets*rate;
        invested=previousTotal+gain+surplus;
        assets=Math.min(Math.max(0,invested),assets+gain);
        const paid=Math.min(planned,Math.max(0,surplus),Math.max(0,invested-assets));
        assets+=paid;
        path.push({month:inputs[i].month,current,improved,invested,planned,expense,paid,income,spending});
        continue;
      }
      current+=Math.max(0,current)*rate+income-spending;
      improved+=Math.max(0,improved)*rate+income-spending*(1-v.cut/100);
      path.push({month:inputs[i].month,current,improved,income,spending});
    }
    paths.push(path);
  }
  const terminal=sorted(paths.map(p=>p[HORIZON].current)),mid=percentile(terminal,.5);
  const chosen=paths.reduce((best,p)=>Math.abs(p[HORIZON].current-mid)<Math.abs(best[HORIZON].current-mid)?p:best,paths[0]);
  const points=chosen.map((p,i)=>{
    const a=sorted(paths.map(x=>x[i].current)),b=sorted(paths.map(x=>x[i].improved));
    const capital=plan&&p.invested!==null?sorted(paths.map(x=>x[i].invested)):null;
    return {...p,low:percentile(a,.1),high:percentile(a,.9),median:percentile(a,.5),
      improvedLow:p.improved===null?null:percentile(b,.1),improvedHigh:p.improved===null?null:percentile(b,.9),improvedMedian:p.improved===null?null:percentile(b,.5),
      ...(plan&&{investedMedian:capital?percentile(capital,.5):null,investedLow:capital?percentile(capital,.1):null,investedHigh:capital?percentile(capital,.9):null})};
  });
  return {points,last:points[HORIZON],firstInvestedGap:points.find(x=>x.invested<-.005)?.month??null,firstGap:points.find(x=>x.current<-.005)?.month??null,
    firstImprovedGap:points.find(x=>x.improved<-.005)?.month??null,monthlySavings:v.spending*v.cut/100,simulations,hasVariation};
}
