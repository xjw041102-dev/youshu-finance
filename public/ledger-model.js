import {active,base,budgetCategories,day,bookOf} from './domain.js';
import {accountMovement} from './explore.js';
import {allowanceMonth} from './offsets.js';
import {reviewReason} from './planning.js';

export const expenseLimit=0;
export const defaultIncome=0;
export const startMonth='1900-01';
export const netExpense=t=>t.type==='expense'?base(t):t.type==='refund'?-base(t):0;
const endOfMonth=m=>new Date(Date.UTC(Number(m.slice(0,4)),Number(m.slice(5)),0)).toISOString().slice(0,10);
export {endOfMonth};
export function paymentRows(rows){
 const config=active(rows,'offsetConfig').find(c=>c.id==='transfer_offset_config');
 return rows.map(row=>{
  const old=config?.transactionOverrides?.[row.id];
  if(row.kind==='transaction'&&old?.category&&!row.data.categoryReviewedAt&&row.data.reviewStatus!=='confirmed')
   return {...row,data:{...row.data,category:old.category}};
  return row;
 });
}
export function incomeMonth(t){return /^\d{4}-\d{2}$/.test(t.budgetMonth||'')?t.budgetMonth:t.date.slice(0,7);}
export function monthlyIncomePlan(rows,m){return active(rows,'fundingPlan').filter(p=>p.period==='month'&&p.key<=m&&(p.carryIncome||p.key===m)).sort((a,b)=>b.key.localeCompare(a.key))[0]?.incomeCents??0;}
export function monthlyExpensePlan(rows,m){return active(rows,'fundingPlan').filter(p=>p.period==='month'&&p.key<=m&&Number.isSafeInteger(p.expenseCents)).sort((a,b)=>b.key.localeCompare(a.key))[0]?.expenseCents??budgetLines(rows,m).reduce((n,b)=>n+b.amountCents,0);}
export function budgetLines(rows,m){
 const map=new Map();
 for(const b of active(rows,'budget').filter(b=>!b.bookId&&b.period!=='year'&&b.month<=m).sort((a,b)=>a.month.localeCompare(b.month)))map.set(b.category,b);
 return [...map.values()];
}
export function monthlyBudget(rows,m){
 const all=active(rows,'transaction'),current=all.filter(t=>t.date.startsWith(m));
 const income=all.filter(t=>t.type==='income'&&incomeMonth(t)===m).reduce((n,t)=>n+base(t),0);
 const byCategory=new Map();
 for(const t of current){if(!['expense','refund'].includes(t.type))continue;byCategory.set(t.category,(byCategory.get(t.category)||0)+netExpense(t));}
 const spent=[...byCategory.values()].reduce((a,b)=>a+b,0);
 const budgets=budgetLines(rows,m).map(b=>({...b,used:budgetCategories(b).reduce((s,c)=>s+(byCategory.get(c)||0),0)}));
 return {income,plan:monthlyIncomePlan(rows,m),spent,gap:spent-income,byCategory,budgets,current};
}
export function walletMovement(t,id){
 if(t.type==='transfer'&&t.fundNature==='investment_principal'&&t.capitalOriginAccountId)
  return accountMovement({...t,accountId:t.capitalOriginAccountId},id);
 if(t.accountId===id&&['expense','refund'].includes(t.type)&&/银行|信用卡|储蓄卡/.test(t.paymentMethod||''))return 0;
 return accountMovement(t,id);
}
// Reverse or advance the nearest known account valuation by its own dated payments.
export function savingsAt(rows,date){
 const accounts=active(rows,'account').filter(a=>['cash','savings'].includes(a.type));
 if(!accounts.length)return null;
 const snapshots=active(rows,'assetSnapshot'),tx=active(rows,'transaction'),positions=active(rows,'investment');
 let result=0;
 for(const a of accounts){
  const marks=snapshots.filter(s=>Number.isFinite(s.accountTotals?.[a.id])).map(s=>({time:s.asOfAt||s.date+'T23:59:59',value:s.accountTotals[a.id]}));
  if(a.balanceKnown!==false&&Number.isFinite(a.balanceCents)){
   const holdings=a.bookId==='alipay'?positions.filter(p=>p.accountId===a.id&&p.status!=='closed').reduce((n,p)=>n+Math.round(p.valueCents*(p.fx||1)),0):0;
   marks.push({time:a.asOfAt||a.asOf+'T23:59:59',value:a.bookId==='alipay'?(a.reportedTotalCents??Math.round(a.balanceCents*(a.fx||1))+holdings):a.balanceCents});
  }
  if(!marks.length)return null;
  if(!marks.some(m=>m.time.slice(0,10)<=date)&&!tx.some(t=>t.accountId===a.id&&t.date<=date))return null;
  const cutoff=date+'T23:59:59',distance=m=>Math.abs(Date.parse(m.time.slice(0,19)+'Z')-Date.parse(cutoff+'Z'));
  marks.sort((a,b)=>distance(a)-distance(b));const mark=marks[0],anchor=mark.time.slice(0,19);
  let value=mark.value;
  for(const t of tx){const at=(t.occurredAt||t.date+'T23:59:59').slice(0,19);
   if(at>cutoff&&at<=anchor)value-=walletMovement(t,a.id);
   else if(at>anchor&&at<=cutoff)value+=walletMovement(t,a.id);
  }
  result+=value;
 }
 return result;
}
export function savingsYear(rows,m,today=day()){
 const year=m.slice(0,4),goal=active(rows,'goal').find(g=>g.savingsYear===year);
 const from=savingsAt(rows,(Number(year)-1)+'-12-31'),to=savingsAt(rows,[today,endOfMonth(m)].sort()[0]);
 return {goal,target:goal?.targetCents??null,from,to,gained:from===null||to===null?null:to-from};
}
export function suspectReasons(tx){
 const reasons=new Map(),expenses=tx.filter(t=>t.type==='expense'&&(t.category==='餐饮'||/美团|餐厅|饭店|火锅/.test(t.merchant||''))).sort((a,b)=>a.date.localeCompare(b.date));
 const byAmount=new Map();for(const t of expenses){const n=base(t);if(!byAmount.has(n))byAmount.set(n,[]);byAmount.get(n).push(t);}
 const add=(t,reason)=>{if(t.categoryReviewedAt||t.reviewStatus==='confirmed')return;if(!reasons.has(t.id))reasons.set(t.id,reason);};
 for(const t of tx){
  if(t.reviewStatus==='pending')reasons.set(t.id,'待核对');
  const reason=reviewReason(t);if(reason)add(t,reason);
  if(t.category==='待分类')add(t,'待分类');
  const amt=base(t),peer=/转账|收款|代付|AA|分摊|群收款/.test(t.merchant||'')||t.category==='转账';
  if(amt>=50000&&(peer||t.type==='transfer'))add(t,'大额转账');
  if(t.type==='expense'&&amt>=50000&&(t.category==='购物'||/美团|淘宝|京东|拼多多/.test(t.merchant||'')))add(t,'大额消费');
  if(t.type==='income'&&peer&&amt>0&&amt<=100000){
   for(let people=2;people<=12;people++)for(const meal of byAmount.get(amt*people)||[]){
    const gap=(Date.parse(t.date)-Date.parse(meal.date))/86400000;
    if(gap>=-1&&gap<=10){add(t,'疑似聚餐分摊');add(meal,'疑似聚餐分摊');}
   }
  }
 }
 return reasons;
}
export function totals(tx){
 const income=tx.reduce((s,t)=>s+(t.type==='income'?base(t):0),0),expense=tx.reduce((s,t)=>s+netExpense(t),0);
 return {income,expense,net:income-expense,count:tx.length};
}
export function direction(t){return t.type==='refund'?'expense':t.type;}
export const accountName=a=>a.name;
