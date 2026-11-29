import {active,base} from './domain.js';
import {monthsOf} from './funding.js';

export function budgetTransactions(rows,{period,key,bookId='',categories=[]}) {
  const months=new Set(monthsOf(period,key)), selected=new Set(categories);
  return active(rows,'transaction').filter(t=>months.has(t.date.slice(0,7))&&
    (!bookId||t.bookId===bookId)&&selected.has(t.category)&&['expense','refund'].includes(t.type))
    .sort((a,b)=>base(b)-base(a)||b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
}
