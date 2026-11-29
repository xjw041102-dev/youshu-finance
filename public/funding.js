import {chartPalette,assetColors} from './visual-theme.js';
// Shared by the browser and the write API. All amounts are integer CNY cents.
import {active,base,day,month,validDate,accountAssets,budgetCategories} from './domain.js';
import {mixedFundExposure} from './investment-rules.js';
export const purposeNames={reserve:'应急储备',short:'近期目标',investment:'长期投资',daily:'日常备用'};
export const assetNames={cash:'现金',equity:'股票',bond:'债券 / 固收',gold:'黄金',wealth:'理财',other:'其他',unknown:'待分类',mixed:'混合资产'};
export const palette=chartPalette;
const monthOK=s=>typeof s==='string'&&validDate(s+'-01');
const positive=n=>Number.isSafeInteger(n)&&n>0&&n<=1e13;
const nonnegative=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e13;
export function monthsBetween(a,b){return (Number(b.slice(0,4))-Number(a.slice(0,4)))*12+Number(b.slice(5,7))-Number(a.slice(5,7))+1;}
export const monthsOf=(period,key)=>period==='year'?Array.from({length:12},(_,i)=>key+'-'+String(i+1).padStart(2,'0')):[key];
const sliceYear=(n,m)=>Math.floor(n/12)+(Number(m.slice(5))<=n%12?1:0);
export function validateFunding(kind,d){
 if(kind==='goal'){
  if(d.purpose!==undefined&&!purposeNames[d.purpose])throw Error('请选择资金用途');
  if(d.startMonth!==undefined&&!monthOK(d.startMonth))throw Error('目标起始月份无效');
  if(d.deadline&&d.startMonth&&d.deadline.slice(0,7)<d.startMonth)throw Error('目标截止日期不能早于开始月份');
  if(d.pausedFrom&&!monthOK(d.pausedFrom))throw Error('暂停月份无效');
  if(d.schedules!==undefined&&(!Array.isArray(d.schedules)||d.schedules.length>120||d.schedules.some(s=>!monthOK(s.startMonth)||!nonnegative(s.monthlyCents))||new Set(d.schedules.map(s=>s.startMonth)).size!==d.schedules.length))throw Error('每月投入计划无效');
 }
 if(kind==='goalFunding'){
  if(!d.goalId||!['opening','contribution','withdrawal','spend','moveIn','moveOut'].includes(d.type)||!positive(d.amountCents)||!validDate(d.date)||d.date<'1900-01-01'||d.date>day()||!d.sourceId||!['account','investment'].includes(d.sourceKind))throw Error('请检查目标、资金来源、日期和金额');
  if(['opening','moveIn','moveOut'].includes(d.type)&&d.transactionId)throw Error('已有资金预留不能关联新投入流水');
 }
 if(kind==='fundingPlan'){
  if(d.expenseCents!==undefined&&!nonnegative(d.expenseCents))throw Error('请检查支出预算');
  if(!['month','year'].includes(d.period)||!(d.period==='month'?monthOK(d.key):/^\d{4}$/.test(d.key))||!nonnegative(d.incomeCents))throw Error('请检查预算期间和预计收入');
  if(!d.goalAmounts||typeof d.goalAmounts!=='object'||Array.isArray(d.goalAmounts)||Object.entries(d.goalAmounts).some(([k,v])=>!k||!nonnegative(v)))throw Error('目标预算无效');
 }
 if(kind==='allocationPlan'){
  if(!d.weights||typeof d.weights!=='object'||Array.isArray(d.weights)||Object.entries(d.weights).some(([k,v])=>!assetNames[k]||!nonnegative(v)||v>10000)||Object.values(d.weights).reduce((s,v)=>s+v,0)!==10000)throw Error('目标配比合计须为100%');
 }
 if(kind==='investment'&&d.exposure!==undefined&&!assetNames[d.exposure])throw Error('资产大类无效');
 for(const k of ['goalId','sourceId','sourceKind','transactionId','purpose','subtype','exposure','scopeAccount','moveId'])if(d[k]!==undefined&&(typeof d[k]!=='string'||d[k].length>250))throw Error('字段内容无效');
}
export function fundingSign(e){return ['withdrawal','spend','moveOut'].includes(e.type)?-1:1;}
export function goalBalance(rows,id,until='9999-12-31'){
 const g=active(rows,'goal').find(g=>g.id===id);return (g?.savedCents||0)+active(rows,'goalFunding').filter(e=>e.goalId===id&&e.date<=until).reduce((s,e)=>s+fundingSign(e)*e.amountCents,0);
}
export function goalMonthly(g,m){
 if(m<(g.startMonth||'1900-01')||g.pausedFrom&&m>=g.pausedFrom||g.deadline&&m>g.deadline.slice(0,7))return 0;
 return [...(g.schedules||[])].filter(s=>s.startMonth<=m).sort((a,b)=>b.startMonth.localeCompare(a.startMonth))[0]?.monthlyCents||0;
}
export function requiredMonthly(g,balance,m=month()){
 if(!g.targetCents)return null;const gap=Math.max(0,g.targetCents-balance);
 return g.deadline?Math.ceil(gap/Math.max(1,monthsBetween(m,g.deadline.slice(0,7)))):null;
}
export function sources(rows){
 const accounts=active(rows,'account'),names=new Map(accounts.map(a=>[a.id,a.name]));
 return [...accounts.filter(a=>a.type!=='debt'&&a.balanceKnown!==false).map(a=>({id:a.id,kind:'account',name:a.name+' · 现金',accountId:a.id,value:Math.round(a.balanceCents*(a.fx||1)),bookId:a.bookId})),...active(rows,'investment').filter(p=>p.status!=='closed').map(p=>({id:p.id,kind:'investment',name:p.name,accountId:p.accountId,accountName:names.get(p.accountId),value:Math.round(p.valueCents*(p.fx||1))}))];
}
export function allocatedTo(rows,kind,id){return active(rows,'goalFunding').filter(e=>e.sourceKind===kind&&e.sourceId===id).reduce((s,e)=>s+fundingSign(e)*e.amountCents,0);}
export function allocationTotals(rows){const src=sources(rows),reserved=active(rows,'goal').reduce((s,g)=>s+goalBalance(rows,g.id),0),total=src.reduce((s,a)=>s+a.value,0);return {total,reserved,available:total-reserved,over:Math.max(src.reduce((s,a)=>s+Math.max(0,allocatedTo(rows,a.kind,a.id)-a.value),0),reserved-total)};}
// Validate a candidate graph, including edits/deletions of linked records.
export function validateFundingGraph(rows,before=rows){
 const bs=active(rows,'budget'),budgetKeys=new Set();for(const b of bs){const key=JSON.stringify([b.period||'month',b.period==='year'?b.year:b.month,b.category,b.bookId||'']);if(budgetKeys.has(key))throw Error('该期间和分类已有预算');budgetKeys.add(key);}for(const bookId of new Set(bs.map(b=>b.bookId||''))){const months=new Set(bs.filter(b=>(b.bookId||'')===bookId).flatMap(b=>monthsOf(b.period||'month',b.period==='year'?b.year:b.month)));for(const m of months){const seen=new Set();for(const b of effectiveBudgets(rows,m,bookId))for(const c of budgetCategories(b)){if(seen.has(c))throw Error(m+' 的 '+c+' 已分配到其他预算');seen.add(c);}}}

 const gs=active(rows,'goal'),events=active(rows,'goalFunding'),tx=new Map(active(rows,'transaction').map(t=>[t.id,t])),src=new Map(sources(rows).map(s=>[s.kind+':'+s.id,s]));
 const goalIds=new Set(gs.map(g=>g.id)),byPair=new Map(),bySource=new Map(),byTx=new Map();
 for(const e of events){
  validateFunding('goalFunding',e);if(!goalIds.has(e.goalId))throw Error('目标仍有关联记录，不能删除目标');
  const key=e.sourceKind+':'+e.sourceId,s=src.get(key);if(!s)throw Error('目标关联的资金来源不存在或余额未知');
  const pair=e.goalId+'|'+key;byPair.set(pair,[...(byPair.get(pair)||[]),e]);bySource.set(key,(bySource.get(key)||0)+fundingSign(e)*e.amountCents);
  if(e.transactionId){
   const t=tx.get(e.transactionId);if(!t)throw Error('目标关联流水不存在，请先解除关联');
   const allowed=e.type==='contribution'?['income','transfer']:e.type==='spend'?['expense']:['transfer'];
   if(!allowed.includes(t.type)||t.internalWithinAccount||t.date!==e.date)throw Error('流水类型或日期与目标记录不符');
   const receiving=t.type==='transfer'?t.toAccountId:t.accountId;
   if(e.type==='contribution'?receiving!==s.accountId:t.accountId!==s.accountId)throw Error('流水账户与目标资金来源不一致');
   const txKey=t.id+':'+(fundingSign(e)>0?'in':'out');byTx.set(txKey,(byTx.get(txKey)||0)+e.amountCents);if(byTx.get(txKey)>base(t))throw Error('关联金额超过流水金额，可能重复计入');
  }
 }
 const moves=new Map();for(const e of events.filter(e=>['moveIn','moveOut'].includes(e.type))){if(!e.moveId)throw Error('资金位置调整缺少关联');moves.set(e.moveId,[...(moves.get(e.moveId)||[]),e]);}
 for(const pair of moves.values()){const [a,b]=pair;if(pair.length!==2||a.type===b.type||a.goalId!==b.goalId||a.amountCents!==b.amountCents||a.date!==b.date||a.sourceKind===b.sourceKind&&a.sourceId===b.sourceId)throw Error('资金位置调整须成对保存');}
 for(const values of byPair.values()){
  let n=0;for(const e of values.sort((a,b)=>a.date.localeCompare(b.date)||fundingSign(b)-fundingSign(a))){n+=fundingSign(e)*e.amountCents;if(n<0)throw Error('取用金额超过该目标在此来源的预留');}
 }
 for(const [key,value] of bySource){const s=src.get(key),prior=allocatedTo(before,s.kind,s.id);
  // A new valuation can reveal a deficit. It must not prevent recording reality.
  if(value>s.value&&value>prior)throw Error('该资金来源可分配余额不足');
 }
 const a=allocationTotals(rows),b=allocationTotals(before);if(a.reserved>a.total&&a.reserved>b.reserved)throw Error('目标预留超过已知总资产');
 for(const kind of ['fundingPlan','allocationPlan']){const seen=new Set();for(const p of active(rows,kind)){const key=kind==='fundingPlan'?p.period+':'+p.key:p.scopeAccount||'';if(seen.has(key))throw Error('该范围已有计划');seen.add(key);if(kind==='allocationPlan'&&p.scopeAccount&&!(p.scopeAccount.startsWith('goal:')?goalIds.has(p.scopeAccount.slice(5)):active(rows,'account').some(a=>a.id===p.scopeAccount)))throw Error('配置账户不存在');}}
 for(const p of active(rows,'fundingPlan'))for(const id of Object.keys(p.goalAmounts))if(!goalIds.has(id))throw Error('目标已用于预算，请先移除预算关联');
}
export function effectiveBudgets(rows,m,bookId=''){
 const list=active(rows,'budget').filter(b=>(b.bookId||'')===bookId),annual=list.filter(b=>b.period==='year'&&b.year===m.slice(0,4)),monthly=list.filter(b=>(b.period||'month')==='month'&&b.month===m),map=new Map(annual.map(b=>[b.category,{...b,amountCents:sliceYear(b.amountCents,m),inherited:true}]));for(const b of monthly)map.set(b.category,b);return [...map.values()];
}
export function fundingBudget(rows,period,key,bookId=''){
 const ms=monthsOf(period,key),plans=active(rows,'fundingPlan'),goals=active(rows,'goal'),events=active(rows,'goalFunding'),transactions=active(rows,'transaction').filter(t=>ms.includes(t.date.slice(0,7))&&(!bookId||t.bookId===bookId));
 const categories=new Map(),goalLines=goals.map(g=>({...g,planned:0,actual:0,balance:goalBalance(rows,g.id)}));let incomePlan=0,hasIncomePlan=false;
 for(const m of ms){
  for(const b of effectiveBudgets(rows,m,bookId)){const v=categories.get(b.category)||{...b,amountCents:0};v.amountCents+=b.amountCents;categories.set(b.category,v);}
  const mp=plans.find(p=>p.period==='month'&&p.key===m),yp=plans.find(p=>p.period==='year'&&p.key===m.slice(0,4));
  if(!bookId){if(mp||yp){incomePlan+=mp?mp.incomeCents:sliceYear(yp.incomeCents,m);hasIncomePlan=true;}
   for(const g of goalLines)g.planned+=mp&&Object.hasOwn(mp.goalAmounts,g.id)?mp.goalAmounts[g.id]:yp&&Object.hasOwn(yp.goalAmounts,g.id)?sliceYear(yp.goalAmounts[g.id],m):goalMonthly(g,m);
  }
 }
 if(!bookId)for(const g of goalLines)g.actual=events.filter(e=>e.goalId===g.id&&ms.includes(e.date.slice(0,7))).reduce((s,e)=>s+(e.type==='contribution'?e.amountCents:e.type==='withdrawal'?-e.amountCents:0),0);
 const budgets=[...categories.values()].map(b=>({...b,used:transactions.filter(t=>budgetCategories(b).includes(t.category)).reduce((s,t)=>s+(t.type==='expense'?base(t):t.type==='refund'?-base(t):0),0)}));
 const expensePlan=budgets.reduce((s,b)=>s+b.amountCents,0),savingPlan=goalLines.filter(g=>g.purpose!=='investment').reduce((s,g)=>s+g.planned,0),investmentPlan=goalLines.filter(g=>g.purpose==='investment').reduce((s,g)=>s+g.planned,0),actualIncome=transactions.filter(t=>t.type==='income').reduce((s,t)=>s+base(t),0),actualSpend=transactions.reduce((s,t)=>s+(t.type==='expense'?base(t):t.type==='refund'?-base(t):0),0);
 return {budgets,goals:bookId?[]:goalLines,incomePlan,hasIncomePlan,expensePlan,savingPlan,investmentPlan,planned:expensePlan+savingPlan+investmentPlan,left:incomePlan-expensePlan-savingPlan-investmentPlan,actualIncome,actualSpend,actualContributions:goalLines.reduce((s,g)=>s+g.actual,0),bonus:transactions.filter(t=>t.type==='income'&&(t.fundNature==='gift'||t.category==='bonus')).reduce((s,t)=>s+base(t),0)};
}
export function exposure(p){return mixedFundExposure(p)||p.exposure||({'股票':'equity','债券':'bond','黄金':'gold','货币基金':'cash','理财':'wealth'}[p.assetClass])||'unknown';}
export function assetLeaves(rows,accountId=''){
 const accounts=active(rows,'account').filter(a=>a.type!=='debt'&&(!accountId||a.id===accountId)),ids=new Set(accounts.map(a=>a.id)),names=new Map(accounts.map(a=>[a.id,a.name]));
 return [...accounts.filter(a=>a.balanceKnown!==false&&a.balanceCents>0).map(a=>({id:a.id,kind:'account',name:a.name+' · '+(a.cashLabel||'现金'),accountId:a.id,accountName:a.name,major:'cash',subtype:a.cashLabel||'账户现金',value:Math.round(a.balanceCents*(a.fx||1))})),...active(rows,'investment').filter(p=>ids.has(p.accountId)&&p.status!=='closed'&&p.valueCents>0).map(p=>({id:p.id,kind:'investment',name:p.name,accountId:p.accountId,accountName:names.get(p.accountId),major:exposure(p),subtype:p.subtype||p.assetClass||'其他',value:Math.round(p.valueCents*(p.fx||1))}))];
}
export function assetTree(rows,accountId='',view='class'){
 const leaves=assetLeaves(rows,accountId),root={name:accountId?active(rows,'account').find(a=>a.id===accountId)?.name:'全部资产',children:[],value:0};
 for(const leaf of leaves){const levels=view==='account'?[leaf.accountName,assetNames[leaf.major]]:[assetNames[leaf.major],leaf.subtype];let at=root;at.value+=leaf.value;for(const name of levels){let child=at.children.find(c=>c.name===name);if(!child){child={name,value:0,children:[],color:view==='class'&&at===root?assetColors[leaf.major]:undefined};at.children.push(child);}child.value+=leaf.value;at=child;}at.children.push({...leaf,children:[]});}
 return root;
}
export function purposeTree(rows){const root={name:'资金用途',value:allocationTotals(rows).total,children:[]};for(const [id,name] of Object.entries(purposeNames)){const children=active(rows,'goal').filter(g=>(g.purpose||'short')===id).map(g=>({name:g.name,value:goalBalance(rows,g.id),id:g.id,kind:'goal',children:[]})).filter(g=>g.value>0);if(children.length)root.children.push({name,color:palette[Object.keys(purposeNames).indexOf(id)],value:children.reduce((s,g)=>s+g.value,0),children});}const free=allocationTotals(rows).available;if(free>0)root.children.push({name:'未分配',color:'#a1a9b2',value:free,children:[]});return root;}
export function investmentAllocation(rows,accountId='',contribution=0){
 const goalId=accountId.startsWith('goal:')?accountId.slice(5):'',leaves=goalId?assetLeaves(rows).map(l=>({...l,value:active(rows,'goalFunding').filter(e=>e.goalId===goalId&&e.sourceId===l.id&&e.sourceKind===l.kind).reduce((n,e)=>n+fundingSign(e)*e.amountCents,0)})).filter(l=>l.value>0):assetLeaves(rows,accountId),plan=active(rows,'allocationPlan').find(p=>(p.scopeAccount||'')===accountId),total=leaves.reduce((s,p)=>s+p.value,0),groups=Object.keys(assetNames).map(key=>({key,name:assetNames[key],value:leaves.filter(l=>l.major===key).reduce((s,l)=>s+l.value,0),weight:plan?.weights[key]||0}));
 const final=total+contribution;for(const g of groups){g.target=Math.round(final*g.weight/10000);g.delta=g.target-g.value;g.buy=0;}
 // Integer-cent proportional filling of positive deficits. No implied sale or order.
 const gaps=groups.map(g=>Math.max(0,g.delta)),sum=gaps.reduce((s,v)=>s+v,0);if(sum&&contribution){let remaining=contribution;for(let i=0;i<groups.length;i++){groups[i].buy=Math.floor(contribution*gaps[i]/sum);remaining-=groups[i].buy;}const order=groups.map((g,i)=>({g,r:contribution*gaps[i]%sum})).filter(x=>x.r).sort((a,b)=>b.r-a.r);for(let i=0;i<remaining;i++)order[i%order.length].g.buy++;}
 return {groups,total,final,plan};
}
