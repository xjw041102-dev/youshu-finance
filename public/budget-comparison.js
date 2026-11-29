import {active,base,budgetCategories} from './domain.js';

// Select matching calendar days for which every tracked payment book has complete coverage.
export function comparisonDays(rows,month,today,bookId=''){
  const [year,number]=month.split('-').map(Number);
  const last=new Date(Date.UTC(year,number-1,0));
  const previous=last.toISOString().slice(0,7);
  const limit=Math.min(last.getUTCDate(),new Date(Date.UTC(year,number,0)).getUTCDate(),
    month===today.slice(0,7)?Number(today.slice(8)):31);
  const books=bookId?[bookId]:['wechat','alipay'];
  const batches=active(rows,'importBatch');
  const covered=date=>books.every(book=>batches.some(batch=>batch.bookId===book&&
    batch.startDate<=date&&batch.endDate>=date&&!batch.partialDates?.includes(date)));
  const days=[];
  for(let i=1;month<=today.slice(0,7)&&i<=limit;i++){
    const suffix=String(i).padStart(2,'0');
    if(covered(month+'-'+suffix)&&covered(previous+'-'+suffix))days.push(suffix);
  }
  return {month,previous,days};
}

export function compareBudgets(rows,budgets,period,bookId=''){
  const days=new Set(period.days);
  const groups=new Map(budgets.map(b=>[b.id,{current:[],previous:[],currentTotal:0,previousTotal:0}]));
  const byCategory=new Map(budgets.flatMap(b=>budgetCategories(b).map(c=>[c,b.id])));
  for(const t of active(rows,'transaction')){
    if(!['expense','refund'].includes(t.type)||(bookId&&bookId!==t.bookId)||!days.has(t.date.slice(8)))continue;
    const group=groups.get(byCategory.get(t.category));
    const month=t.date.slice(0,7),side=month===period.month?'current':month===period.previous?'previous':'';
    if(!group||!side)continue;
    group[side].push(t);
    group[side+'Total']+=(t.type==='refund'?-1:1)*base(t);
  }
  for(const group of groups.values())for(const side of ['current','previous']){
    group[side].sort((a,b)=>base(b)-base(a)||b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
  }
  return groups;
}
