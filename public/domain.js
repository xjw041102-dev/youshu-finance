import {validateOffsetConfig} from './offsets.js';
import {validateFunding,goalBalance,effectiveBudgets} from './funding.js';
import {validatePlanning} from './planning.js';
export let LEDGER_START='1900-01-01';
export function configureLedgerStart(rows){const dates=rows.filter(r=>!r.deleted).flatMap(r=>[r.data?.date,r.data?.asOf,r.data?.month?r.data.month+'-01':null]).filter(d=>validDate(d)&&d>='1900-01-01'&&d<=day());LEDGER_START=dates.length?dates.sort()[0]:day();}
export const books=[['wechat','微信'],['alipay','支付宝'],['securities','证券账户'],['unassigned','其他 / 未分账本']];
export const bookName=id=>books.find(b=>b[0]===id)?.[1]||'全部账本';
export const bookOf=t=>t.bookId||'unassigned';
export const categories=['餐饮','交通','购物','居住','学习','健康','娱乐','人情','旅行','订阅','其他','服务','酒店','转账','待分类'];
export const budgetCategories=b=>b.matchCategories||[b.category];
export const incomeCategories=['工资','生活费','兼职','奖金','bonus','利息','其他收入'];
export const kinds=['transaction','account','budget','goal','investment','recurring','importBatch','assetSnapshot','goalFunding','fundingPlan','allocationPlan','offsetConfig','preferences'];
export const day=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export const month=()=>day().slice(0,7);
export function cents(v){const s=String(v).trim();if(!/^-?\d+(\.\d{1,2})?$/.test(s))throw Error('金额最多保留两位小数');const n=Math.round(Number(s)*100);if(!Number.isSafeInteger(n)||Math.abs(n)>1e13)throw Error('金额超出范围');return n;}
export function money(n,currency='CNY'){return new Intl.NumberFormat('zh-CN',{style:'currency',currency,maximumFractionDigits:2}).format((n||0)/100);}
export function validDate(s){try{return /^\d{4}-\d{2}-\d{2}$/.test(s)&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;}catch{return false;}}
const safeText=(v,max=180)=>typeof v==='string'&&v.length<=max;
export function validate(kind,v){
 if(kind==='preferences'){if(v.id!==undefined||!Array.isArray(v.targets)||v.targets.length>30)throw Error('请检查投资目标');const syms=new Set();for(const t of v.targets){if(!/^(?:[A-Z][A-Z0-9.-]{0,12}|[0-9]{6}\.(?:SS|SZ))$/.test(t.symbol||'')||typeof t.name!=='string'||t.name.length>60||typeof t.tag!=='string'||t.tag.length>20||!Number.isFinite(t.weight)||t.weight<0||t.weight>100||syms.has(t.symbol))throw Error('请检查目标代码、名称和比例');syms.add(t.symbol);}if(v.targets.length&&Math.abs(v.targets.reduce((n,t)=>n+t.weight,0)-100)>.001)throw Error('目标配比合计须为100%');}
 if(!kinds.includes(kind)||!v||typeof v!=='object'||Array.isArray(v))throw Error('记录类型不正确');
 if(JSON.stringify(v).length>16000)throw Error('记录内容过长');
 for(const key of ['name','merchant','category','note','accountId','toAccountId','externalId','source','batchId','refundOf','bookId','subcategory','originalCategory','occurredAt','symbol','maturityDate','cashLabel','asOfAt','linkedTransferId','fundNature','expenseScope','reviewStatus','status','realizedDate','cashAvailability','purpose','openingAssetsDate'])if(v[key]!==undefined&&!safeText(v[key],key==='note'?1200:250))throw Error('文字内容过长');
 for(const [k,n] of Object.entries(v))if(k.endsWith('Cents')&&!((kind==='account'&&k==='balanceCents'&&n===null&&v.balanceKnown===false)||(kind==='investment'&&k==='costCents'&&n===null&&v.costKnown===false))&&(!Number.isSafeInteger(n)||Math.abs(n)>1e13))throw Error('金额必须以分保存');
 if(v.currency&&!['CNY','USD','HKD','EUR','JPY','GBP'].includes(v.currency))throw Error('币种不支持');
 if(v.fx!==undefined&&(!Number.isFinite(v.fx)||v.fx<=0||v.fx>100000))throw Error('汇率不正确');
 if(v.currency==='CNY'&&v.fx!==undefined&&v.fx!==1)throw Error('人民币汇率必须为1');
 if(v.bookId!==undefined&&v.bookId!==''&&!books.some(b=>b[0]===v.bookId))throw Error('请选择有效账本');
 if(v.occurredAt!==undefined&&!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d\+08:00$/.test(v.occurredAt))throw Error('记录时间不正确');
 if(kind==='importBatch'&&(!v.bookId||!validDate(v.startDate)||!validDate(v.endDate)||v.startDate>v.endDate||!Number.isInteger(v.transactionCount)||v.transactionCount<0))throw Error('请检查导入范围和笔数');
 if(kind==='transaction'){
  if(!validDate(v.date)||!['income','expense','transfer','refund'].includes(v.type)||!(v.amountCents>0)||!v.currency||!v.fx)throw Error('请检查日期、类型、金额和币种');
  if(v.occurredAt&&v.occurredAt.slice(0,10)!==v.date)throw Error('时间与交易日期不一致');
  if(v.type!=='transfer'&&!v.category)throw Error('请选择分类');
  if(v.type==='transfer'&&v.accountId&&v.accountId===v.toAccountId)throw Error('转出与转入账户不能相同');
 }
 if(['account','investment'].includes(kind)&&(!v.currency||!v.fx))throw Error('请填写币种和汇率');
 if(kind==='account'&&(!v.name||!['cash','savings','investment','debt'].includes(v.type)||(v.balanceKnown===false?v.balanceCents!==null:(!Number.isSafeInteger(v.balanceCents)||v.balanceCents<0))||!validDate(v.asOf)))throw Error('请检查账户名称、类型、余额和日期');
 if(kind==='budget'&&(!['month','year'].includes(v.period||'month')||((v.period||'month')==='year'?!/^\d{4}$/.test(v.year||''):!validDate(v.month+'-01'))||!v.category||!(v.amountCents>0)||!['fixed','nonmonthly','flex'].includes(v.group)))throw Error('请检查预算月份、分类和金额');
 if(kind==='budget'&&v.matchCategories!==undefined&&(!Array.isArray(v.matchCategories)||!v.matchCategories.length||v.matchCategories.some(c=>!categories.includes(c))||new Set(v.matchCategories).size!==v.matchCategories.length))throw Error('请选择有效且不重复的预算分类');
 if(kind==='goal'&&(!v.name||!(v.targetCents>0||v.targetCents===0&&v.purpose==='investment')||!(v.savedCents>=0)||(v.deadline&&!validDate(v.deadline))))throw Error('请检查目标名称、金额和日期');
 if(kind==='investment'&&(!v.name||!v.accountId||(v.costKnown===false?v.costCents!==null:!(v.costCents>=0))||!(v.valueCents>=0)||!validDate(v.asOf)))throw Error('请检查投资所属账户、金额和估值日期');
 if(kind==='investment'&&((v.quantity!==undefined&&(!Number.isFinite(v.quantity)||v.quantity<0))||(v.quantitySince&&(!validDate(v.quantitySince)||v.quantitySince>day()))||(v.maturityDate&&!validDate(v.maturityDate))))throw Error('请检查份额和到期日期');
 if(kind==='recurring'&&(!v.name||!(v.amountCents>0)||!Number.isInteger(v.dueDay)||v.dueDay<1||v.dueDay>31||!v.category))throw Error('请检查周期账单名称、金额和扣款日');
 if(kind==='offsetConfig')validateOffsetConfig(v);
 validatePlanning(kind,v);
 validateFunding(kind,v);
 return v;
}
export function active(rows,kind){return rows.filter(r=>!r.deleted&&r.kind===kind).map(r=>({...r.data,id:r.id,version:r.version}));}
export const base=t=>Math.round(t.amountCents*(t.fx||1));
export function summarize(rows,m=month(),bookId=''){
 const all=active(rows,'transaction'),monthTx=all.filter(t=>t.date.startsWith(m)),tx=monthTx.filter(t=>!bookId||bookOf(t)===bookId),accounts=active(rows,'account'),positions=active(rows,'investment'),goals=active(rows,'goal'),budgets=/^\d{4}-\d{2}$/.test(m)?effectiveBudgets(rows,m,bookId):[];
 const income=tx.filter(t=>t.type==='income').reduce((s,t)=>s+base(t),0),spend=tx.reduce((s,t)=>s+(t.type==='expense'?base(t):t.type==='refund'?-base(t):0),0);
 const byIncomeCategory=Object.create(null);for(const t of tx.filter(t=>t.type==='income'))byIncomeCategory[t.category]=(byIncomeCategory[t.category]||0)+base(t);
 const byCategory=Object.create(null);for(const t of tx){if(t.type==='expense'||t.type==='refund')byCategory[t.category]=(byCategory[t.category]||0)+(t.type==='refund'?-1:1)*base(t);}
 const positionValue=positions.reduce((s,p)=>s+Math.round(p.valueCents*(p.fx||1)),0);
 const cash=accounts.filter(a=>a.type!=='debt').reduce((s,a)=>s+Math.round(a.balanceCents*(a.fx||1)),0),debt=accounts.filter(a=>a.type==='debt').reduce((s,a)=>s+Math.round(a.balanceCents*(a.fx||1)),0);
 const liquid=accounts.filter(a=>['cash','savings','investment'].includes(a.type)).reduce((s,a)=>s+Math.round(a.balanceCents*(a.fx||1)),0),reserved=goals.reduce((s,g)=>s+goalBalance(rows,g.id),0);
 const budgetTotal=budgets.reduce((s,b)=>s+b.amountCents,0),budgetSpend=budgets.reduce((s,b)=>s+budgetCategories(b).reduce((n,c)=>n+(byCategory[c]||0),0),0);
 const daily=Object.create(null);for(const t of tx){daily[t.date]=(daily[t.date]||0)+(t.type==='expense'?base(t):t.type==='refund'?-base(t):0);}
 const byBook=books.map(([id,name])=>{const list=monthTx.filter(t=>bookOf(t)===id);const income=list.filter(t=>t.type==='income').reduce((v,t)=>v+base(t),0),spend=list.reduce((v,t)=>v+(t.type==='expense'?base(t):t.type==='refund'?-base(t):0),0);return {id,name,count:list.length,income,spend,net:income-spend};});
 return {month:m,bookId,byBook,tx,income,spend,net:income-spend,byCategory,byIncomeCategory,daily,accounts,positions,goals,budgets,assets:cash+positionValue,debt,netWorth:cash+positionValue-debt,liquid,reserved,unreserved:liquid-reserved,budgetTotal,budgetSpend,budgetLeft:budgetTotal-budgetSpend,unbudgeted:Object.entries(byCategory).filter(([c])=>!budgets.some(b=>budgetCategories(b).includes(c))).reduce((s,[,v])=>s+v,0)};
}
export function analysis(rows,m=month(),bookId=''){
 const s=summarize(rows,m,bookId);const prev=new Date(m+'-01T00:00:00Z');prev.setUTCMonth(prev.getUTCMonth()-1);const previous=prev.toISOString().slice(0,7),p=summarize(rows,previous,bookId);
 const changes=[...new Set([...Object.keys(s.byCategory),...Object.keys(p.byCategory)])].map(category=>({category,amount:s.byCategory[category]||0,previous:p.byCategory[category]||0,change:(s.byCategory[category]||0)-(p.byCategory[category]||0)})).sort((a,b)=>b.change-a.change);
 return {month:m,bookId,bookName:bookName(bookId),byBook:s.byBook,previousMonth:previous,transactions:s.tx.length,previousTransactions:p.tx.length,income:s.income,byIncomeCategory:s.byIncomeCategory,coverage:active(rows,'importBatch').filter(b=>(!bookId||b.bookId===bookId)&&b.startDate.slice(0,7)<=m&&b.endDate.slice(0,7)>=m),spend:s.spend,net:s.net,changes,budgetTotal:s.budgetTotal,budgetLeft:s.budgetLeft,unbudgeted:s.unbudgeted,goals:s.goals.map(g=>({name:g.name,targetCents:g.targetCents,savedCents:goalBalance(rows,g.id),deadline:g.deadline})),currency:'CNY',basis:'按交易发生日统计；退款冲减退款发生月原分类；自己账户间转账/还本金不计收支；用途未明的对外转账按支出分类“转账”保留；外币按每笔保存汇率折算。账户为手动余额快照，不保证与流水完整对账。缺少记录不等于实际无收支。'};
}
export function analysisText(rows,m=month(),bookId=''){
 const a=analysis(rows,m,bookId);return `请根据以下已记账数据分析我的个人财务，指出不确定性，区分事实与建议，不推测未提供的消费动机。请解释主要变化、预算调整选项，以及需要我补充的信息。不要把转账当收入，也不要提供未经我确认的交易指令。\n\n账本：${a.bookName}\n月份：${a.month}\n已记录交易：${a.transactions}笔（上月${a.previousTransactions}笔）\n收入：${money(a.income)}；净支出：${money(a.spend)}；结余：${money(a.net)}\n收入构成：${Object.entries(a.byIncomeCategory).map(([c,n])=>c+' '+money(n)).join('；')||'暂无收入记录'}\n导入覆盖：${JSON.stringify(a.coverage.map(({bookId,startDate,endDate,transactionCount,cutoffNote})=>({bookId,startDate,endDate,transactionCount,cutoffNote})))}\n已设置分类预算：${money(a.budgetTotal)}；分类预算余额：${money(a.budgetLeft)}；未设预算分类净支出：${money(a.unbudgeted)}\n分类变化：\n${a.changes.map(c=>`${c.category}：本月${money(c.amount)}，上月${money(c.previous)}，变化${money(c.change)}`).join('\n')}\n目标：${JSON.stringify(a.goals)}\n口径：${a.basis}\n这是账本中已有记录的汇总，可能不是完整实际财务状况。`;
}
export function recurringDate(m,dueDay){const days=new Date(Number(m.slice(0,4)),Number(m.slice(5)),0).getDate();return m+'-'+String(Math.min(days,dueDay)).padStart(2,'0');}

export const budgetPeriod=b=>b.period||'month';
export const budgetKey=b=>budgetPeriod(b)==='year'?b.year:b.month;

export function validateLedgerDate(op){if(!op.deleted&&op.kind==='transaction'&&op.data.date<'1900-01-01')throw Error('日期不能早于1900年');}
export function accountAssets(rows,account){const positions=active(rows,'investment').filter(p=>p.accountId===account.id);const invested=positions.reduce((n,p)=>n+Math.round(p.valueCents*(p.fx||1)),0);const cash=account.balanceKnown===false?null:Math.round(account.balanceCents*(account.fx||1));return {positions,invested,cash,total:cash===null?null:cash+invested};}
