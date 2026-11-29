import {active,base,day,validDate} from './domain.js';

export const natureLabels={consumption:'消费',living_allowance:'固定生活费',gift:'赠与 / bonus',earmarked_support:'专项资助',earned_income:'劳动收入',other_income:'其他收入',internal_transfer:'内部转账',investment_principal:'投资本金转入 / 转出'};
export function natureOptions(type){return type==='income'?['living_allowance','gift','earmarked_support','earned_income','other_income']:type==='transfer'?['internal_transfer','investment_principal']:['consumption'];}
export function natureOf(t){
 if(t.fundNature)return t.fundNature;
 if(t.type==='income')return t.category==='生活费'?'living_allowance':['bonus','奖金'].includes(t.category)?'gift':['工资','兼职'].includes(t.category)?'earned_income':'other_income';
 return t.type==='transfer'?'internal_transfer':'consumption';
}
export function expenseScopeOf(t,transactions=[]){
 const original=t.type==='refund'&&t.refundOf?transactions.find(x=>x.id===t.refundOf&&x.type==='expense'):null;
 return original?.expenseScope||t.expenseScope||'regular';
}
export function spendingRows(rows,scope='all'){
 if(scope==='all')return rows;
 const tx=active(rows,'transaction');
 return rows.filter(r=>r.kind!=='transaction'||!['expense','refund'].includes(r.data.type)||expenseScopeOf(r.data,tx)===scope);
}
export function reviewReason(t){
 if(t.reviewStatus==='confirmed')return '';
 if(t.reviewStatus==='pending')return '待确认用途';
 if(t.type==='expense'&&['转账','待分类'].includes(t.category))return '待确认用途';
 if(t.type==='expense'&&t.category==='服务'&&/美团/.test(t.merchant||''))return '待区分餐饮 / 酒店';
 return '';
}
export function reviewQueue(tx){return tx.filter(t=>reviewReason(t)).sort((a,b)=>base(b)-base(a)||b.date.localeCompare(a.date));}
export function incomeSources(tx){const sums={};for(const t of tx.filter(t=>t.type==='income')){const n=natureOf(t);sums[n]=(sums[n]||0)+base(t);}return Object.entries(sums).sort((a,b)=>b[1]-a[1]);}
export function liquiditySummary(rows,accountIds=[],today=day()){
 const accounts=active(rows,'account').filter(a=>!accountIds.length||accountIds.includes(a.id)),ids=new Set(accounts.map(a=>a.id)),positions=active(rows,'investment').filter(p=>ids.has(p.accountId)&&p.status!=='closed');
 let available=0,unverified=0,unknownAccounts=0;
 for(const a of accounts){if(a.type==='debt')continue;if(a.balanceKnown===false){unknownAccounts++;continue;}const cash=a.balanceCents,fx=a.fx||1;
  if(Number.isSafeInteger(a.availableCents)){available+=Math.round(a.availableCents*fx);unverified+=Math.round((cash-a.availableCents)*fx);}
  else if(a.type!=='investment'||a.cashAvailability==='available'||a.cashLabel==='余额宝')available+=Math.round(cash*fx);
  else unverified+=Math.round(cash*fx);
 }
 const dated=positions.filter(p=>p.maturityDate),datedValue=dated.reduce((n,p)=>n+Math.round(p.valueCents*(p.fx||1)),0),other=positions.filter(p=>!p.maturityDate).reduce((n,p)=>n+Math.round(p.valueCents*(p.fx||1)),0);
 const tx=active(rows,'transaction'),end=today.slice(0,7)+'-01',startDate=new Date(end+'T00:00:00Z');startDate.setUTCMonth(startDate.getUTCMonth()-3);const start=startDate.toISOString().slice(0,10);
 const ordinary=tx.filter(t=>t.date>=start&&t.date<end&&ids.has(t.accountId)&&expenseScopeOf(t,tx)==='regular').reduce((n,t)=>n+(t.type==='expense'?base(t):t.type==='refund'?-base(t):0),0);
 const monthly=Math.max(0,ordinary/3),months=monthly?available/monthly:null;
 return {available,unverified,unknownAccounts,datedValue,other,monthly,months,baselineStart:start,baselineEnd:end,dated:dated.sort((a,b)=>a.maturityDate.localeCompare(b.maturityDate))};
}
export function assetBridge(rows,range){
 const snapshots=active(rows,'assetSnapshot').filter(s=>s.date>=range.start&&s.date<=range.end).sort((a,b)=>a.date.localeCompare(b.date)||(a.asOfAt||'').localeCompare(b.asOfAt||'')||a.id.localeCompare(b.id));
 const first=snapshots[0],last=snapshots.at(-1);
 if(!first||!last||first.date===last.date)return {ready:false,snapshots,first,last};
 const time=t=>(t.occurredAt||t.date+'T23:59:59').slice(0,19),from=(first.asOfAt||first.date+'T23:59:59').slice(0,19),to=(last.asOfAt||last.date+'T23:59:59').slice(0,19);
 const tx=active(rows,'transaction').filter(t=>time(t)>from&&time(t)<=to);
 const income=tx.filter(t=>t.type==='income').reduce((n,t)=>n+base(t),0),spend=tx.reduce((n,t)=>n+(t.type==='expense'?base(t):t.type==='refund'?-base(t):0),0);
 const datedPnl=active(rows,'investment').filter(p=>p.status==='closed'&&p.realizedDate&&p.realizedDate>first.date&&p.realizedDate<=last.date).reduce((n,p)=>n+Math.round((p.realizedPnlCents||0)*(p.fx||1)),0);
 const unresolved=last.netWorthCents-first.netWorthCents-income+spend-datedPnl;
 return {ready:true,snapshots,first,last,income,spend,datedPnl,unresolved,change:last.netWorthCents-first.netWorthCents};
}
export function validatePlanning(kind,v){
 if(kind==='transaction'){
  if(v.fundNature!==undefined&&!natureOptions(v.type).includes(v.fundNature))throw Error('资金性质与收支类型不匹配');
  if(v.expenseScope!==undefined&&!['regular','oneoff'].includes(v.expenseScope))throw Error('请选择支出范围');
  if(v.reviewStatus!==undefined&&!['auto','pending','confirmed'].includes(v.reviewStatus))throw Error('确认状态无效');
 }
 if(kind==='account'){
  if(v.openingAssetsCents!==undefined&&v.openingAssetsCents<0)throw Error('初始资产不能为负数');
  if(v.openingAssetsDate&&!validDate(v.openingAssetsDate))throw Error('初始资产日期无效');
  if(v.availableCents!==undefined&&(!Number.isSafeInteger(v.availableCents)||v.availableCents<0||v.balanceKnown===false||v.availableCents>v.balanceCents))throw Error('可取金额不能超过已知现金余额');
  if(v.cashAvailability!==undefined&&!['available','unverified'].includes(v.cashAvailability))throw Error('请选择现金可用状态');
 }
 if(kind==='investment'){
  if(v.status!==undefined&&!['holding','closed'].includes(v.status))throw Error('持仓状态无效');
  if(v.status==='closed'&&(v.valueCents!==0||!Number.isSafeInteger(v.realizedPnlCents)))throw Error('已结束投资须填写已实现损益，当前市值应为零');
  if(v.realizedDate&&!validDate(v.realizedDate))throw Error('损益日期无效');
  if(v.status!=='closed'&&(v.realizedDate||v.realizedPnlCents!==undefined))throw Error('已实现损益请记录为已结束投资');
 }
 if(kind==='assetSnapshot'&&(!validDate(v.date)||v.date<'1900-01-01'||v.date>day()||!Number.isSafeInteger(v.netWorthCents)))throw Error('请填写资产快照日期和净资产');
}
