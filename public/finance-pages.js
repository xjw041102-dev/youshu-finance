import {stackChart,cumulativeChart} from './visual-charts.js';
import {active,base,bookName,bookOf,budgetCategories,categories,incomeCategories,cents,day,accountAssets} from './domain.js';
import {budgetProgress} from './budget-progress.js';
import {comparisonDays,compareBudgets} from './budget-comparison.js';
import {donutChart,analyticsData} from './analytics.js';
import {monthlyBudget,savingsYear,monthlyExpensePlan,endOfMonth,totals,netExpense,suspectReasons,accountName,incomeMonth} from './ledger-model.js';
import {colorOf} from './explore.js';
import {liquiditySummary,natureOf,natureLabels} from './planning.js';
export const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sorted=items=>[...items].sort((a,b)=>base(b)-base(a)||b.date.localeCompare(a.date));
const tag=(s)=>'<span class="tag" style="--tag:'+colorOf(s)[0]+'">'+esc(s)+'</span>';
const today=day;
const bar=(pct,tone)=>`<div class="flow-meter"><i style="width:${Math.min(100,Math.max(0,pct))}%;background:${tone}"></i></div>`;
const states={healthy:'#208168',watch:'#ab751a',over:'#ae4552',unset:'#8491a0'};
export const metricStrip=(pairs)=>'<div class="flow-metrics">'+pairs.map(([name,value])=>`<div><span>${name}</span><strong>${value}</strong></div>`).join('')+'</div>';
const opt=(k,l,v)=>`<option value="${esc(k)}" ${k===v?'selected':''}>${esc(l)}</option>`;
const box=(title,body)=>`<section class="card section-space"><div class="card-heading"><h3>${title}</h3></div>${body}</section>`;
const categoryList=(entries,fmt)=>entries.map(([c,v])=>`<div class="list-line"><span class="grow">${tag(c)}</span><b>${fmt(v)}</b></div>`).join('');
function mixGap(cents){const a=Math.min(1,Math.max(0,Math.abs(cents)-20000)/80000);return `hsl(${cents<0?48-46*a:48+100*a} 55% ${93-14*a}%)`;}
export function createFinancePages(ctx){
 const {rows,month,fmt,modal,close,render,save,toast}=ctx;
 let ledgerReview=false,reviewLimit=45,reviewBook='',reviewPage=0,checked=new Set(),draft=new Map(),baseline=new Map(),reviewReasonMap=new Map();
 let rankPage=0,budgetAnalysis=false,accountMode='all',showConsumption=false;
 function bills(title,tx){modal(esc(title),tx.length?ctx.table(sorted(tx),Infinity,'amount'):'<p>暂无流水</p>',true);}
 function budgetView(){
  const r=rows(),m=month(),b=monthlyBudget(r,m),goal=savingsYear(r,m),dates=comparisonDays(r,m,today()),comp=compareBudgets(r,b.budgets,dates);
  const entries=[...b.byCategory].sort((a,b)=>b[1]-a[1]);
  const expenseLimit=monthlyExpensePlan(r,m),incomePct=b.plan?100*b.income/b.plan:0,spendPct=expenseLimit?100*b.spent/expenseLimit:0;
  const incomeColor=b.income>=b.plan?states.healthy:incomePct>=80?states.watch:states.over;
  const level=(name,actual,plan,pct,color,edit)=>`<div class="flow-level" style="--level-color:${color};--level-tint:${color}12"><span>${name}</span><strong>${fmt(actual)} <small>/ ${edit?`<button class="link" data-flow="${edit}" aria-label="${edit==='expense'?'修改支出预算':'修改收入预算'}">${fmt(plan)}</button>`:fmt(plan)}</small></strong>${bar(pct,color)}<small>${pct.toFixed(1)}%</small></div>`;
  const cards=b.budgets.map(line=>{
   const p=budgetProgress(line.used,line.amountCents),g=comp.get(line.id),d=g.currentTotal-g.previousTotal;
   return `<article class="flow-category budget-state-${p.state}"><button class="link flow-card-action" data-budget-bills="${esc(line.id)}"><span>${esc(line.name||line.category)} <small>${p.label}</small></span><strong>${p.remaining<0?'超出':'剩余'} ${fmt(Math.abs(p.remaining))}</strong><span>已用 ${fmt(line.used)} / ${fmt(line.amountCents)} · ${p.percent??0}%</span>${bar(p.width,states[p.state])}</button><button class="link" data-budget-change="${esc(line.id)}">${dates.days.length?'较上月同期'+(d===0?'持平':(d>0?'多花 ':'少花 ')+fmt(Math.abs(d))):'同期记录不足'}</button><button class="link adjust-budget" data-adjust-budget="${esc(line.id)}">调整</button></article>`;
  }).join('');
  const year=m.slice(0,4),years=Array.from({length:Math.max(1,Number(today().slice(0,4))+2-Math.min(Number(m.slice(0,4)),...r.filter(x=>!x.deleted).map(x=>Number((x.data.date||x.data.month||today()).slice(0,4)))))},(_,i)=>String(Math.min(Number(m.slice(0,4)),...r.filter(x=>!x.deleted).map(x=>Number((x.data.date||x.data.month||today()).slice(0,4))))+i));
  if(!years.includes(year))years.push(year);
  const toolbar=`<div class="flow-toolbar budget-top"><h2>本月预算执行情况</h2><div class="period-picker"><select id="budget-year" aria-label="预算年份">${years.reverse().map(y=>opt(y,y+'年',year)).join('')}</select><select id="budget-month-number" aria-label="预算月份">${Array.from({length:12},(_,i)=>opt(String(i+1).padStart(2,'0'),(i+1)+'月',m.slice(5))).join('')}</select></div><div class="section-tabs"><button data-flow="budget-overview" aria-pressed="${!budgetAnalysis}">预算总览</button><button data-flow="budget-analysis" aria-pressed="${budgetAnalysis}">预算分析</button></div></div>`;
  if(budgetAnalysis)return toolbar+budgetAnalysisView(b,m);
  return `${toolbar}
  <div class="budget-highlights" aria-label="本月预算总览">
  <div class="budget-highlight highlight-income"><span>实际收入</span><strong>${fmt(b.income)}</strong></div>
  <div class="budget-highlight highlight-expense"><span>实际消费</span><strong>${fmt(b.spent)}</strong></div>
  <div class="budget-highlight highlight-net"><span>本月结余</span><strong class="${-b.gap<0?'fall':'rise'}">${fmt(-b.gap)}</strong></div>
  <div class="budget-highlight highlight-plan"><span>消费预算</span><strong>${fmt(expenseLimit)}</strong></div>
  </div>
  <section class="card execution"><div class="flow-ring">${donutChart(entries,fmt)}</div><div class="execution-values">
  ${level('实际收入 / 预计收入',b.income,b.plan,incomePct,incomeColor,'income')}${level('实际消费 / 预计消费',b.spent,expenseLimit,spendPct,states[budgetProgress(b.spent,expenseLimit).state],'expense')}
  <div class="flow-gap ${-b.gap<0?'is-negative':'is-positive'}" style="background:${mixGap(-b.gap)}"><span>结余</span><strong>${fmt(-b.gap)}</strong></div></div></section>
  <div class="flow-toolbar section-space"><h3>本月预算分类执行情况</h3><button class="primary" data-action="add-budget">添加消费预算</button><button class="primary" data-flow="savings">添加年度储蓄目标</button><button class="export-review" data-flow="export-month">📤 导出复盘</button></div>
  <div class="flow-categories">${cards}</div>
  <section class="card section-space"><div class="card-heading"><h3>${m.slice(0,4)} 年度储蓄目标</h3><button class="link" data-flow="savings">调整目标</button></div>${metricStrip([['年初余额',goal.from===null?'—':fmt(goal.from)],['当前余额',goal.to===null?'—':fmt(goal.to)],['已增加',goal.gained===null?'—':fmt(goal.gained)],['年度目标',goal.target===null?'—':fmt(goal.target)]])}</section>
  `;
 }
 function budgetAnalysisView(b,m){
  const expenseLimit=monthlyExpensePlan(rows(),m);
  const n=Number(endOfMonth(m).slice(-2)),cut=m===today().slice(0,7)?Number(today().slice(8)):n;
  const average=m>today().slice(0,7)?null:b.spent/cut;
  const groups=Array.from({length:n},()=>new Map()),daily=Array(n).fill(0);
  for(const t of b.current){const i=Number(t.date.slice(8))-1,v=netExpense(t);daily[i]+=v;if(v)groups[i].set(t.category,(groups[i].get(t.category)||0)+v);}
  const columns=groups.map((g,i)=>({label:m+'-'+String(i+1).padStart(2,'0'),short:(i+1)+'日',parts:[...g].map(([name,value])=>({name,value,attrs:`data-spend-category="${esc(name)}" data-from="${m}-${String(i+1).padStart(2,'0')}" data-until="${m}-${String(i+1).padStart(2,'0')}" role="button"`}))}));
  const categoryLegend='<div class="consumption-legend">'+[...b.byCategory].filter(([,v])=>v!==0).sort((a,b)=>b[1]-a[1]).map(([name,value])=>`<button class="link" data-spend-category="${esc(name)}" data-from="${m}-01" data-until="${endOfMonth(m)}"><span><i style="background:${colorOf(name)[0]}"></i>${esc(name)}</span><strong>${fmt(value)}</strong></button>`).join('')+'</div>';
  return box('每日消费与预算' ,`<div class="chart-summary">实际消费 <b>${fmt(b.spent)}</b><span>月度预算 <b>${fmt(expenseLimit)}</b></span><span style="color:#7c8794">┄ 日预算 <b>${fmt(expenseLimit/n)}</b></span></div>${stackChart(columns,fmt,{budget:expenseLimit/n,average,fit:true})}${categoryLegend}`)+box('累计消费与预算进度',cumulativeChart(daily,m,expenseLimit,fmt,cut));
 }
 function exportMonth(){
  const m=month(),r=rows(),b=monthlyBudget(r,m),g=savingsYear(r,m),tx=b.current.slice().sort((a,b)=>a.date.localeCompare(b.date));
  const md=v=>String(v??'').replace(/\|/g,'\\|').replace(/[\r\n]+/g,' ');
  const amount=n=>(n/100).toFixed(2);
  const lines=['# '+m+' 月度复盘','','## 预算','',`预计收入 ${amount(b.plan)} 元，实际收入 ${amount(b.income)} 元。预计消费 ${amount(monthlyExpensePlan(r,m))} 元，实际消费 ${amount(b.spent)} 元。结余 ${amount(-b.gap)} 元。`,'','| 类别 | 计划 | 实际 | 剩余 |','|---|---:|---:|---:|',...b.budgets.map(v=>`| ${md(v.name||v.category)} | ${amount(v.amountCents)} | ${amount(v.used)} | ${amount(v.amountCents-v.used)} |`),'','## 年度储蓄','',`目标 ${g.target===null?'—':amount(g.target)} 元，当前余额 ${g.to===null?'—':amount(g.to)} 元，年初 ${g.from===null?'—':amount(g.from)} 元，截至本月增加 ${g.gained===null?'—':amount(g.gained)} 元。`,''];
  const allocated=active(r,'transaction').filter(t=>t.type==='income'&&incomeMonth(t)===m);
  lines.push('','## 预算归属收入','','| 到账日期 | 归属月份 | 来源 | 金额 |','|---|---|---|---:|',...allocated.map(t=>`| ${t.date} | ${incomeMonth(t)} | ${md(t.merchant)} | ${amount(base(t))} |`));
  lines.push('','## 分类消费' ,'','| 类别 | 净消费 | 占比 |','|---|---:|---:|',...[...b.byCategory].sort((a,b)=>b[1]-a[1]).map(([c,n])=>`| ${md(c)} | ${amount(n)} | ${b.spent?(100*n/b.spent).toFixed(1):'0.0'}% |`));
  lines.push('','## 账户收支','','| 账户 | 收入 | 净支出 | 结余 | 笔数 |','|---|---:|---:|---:|---:|');
  for(const book of [...new Set(tx.map(bookOf))]){const part=tx.filter(t=>bookOf(t)===book),s=totals(part);lines.push(`| ${md(bookName(book))} | ${amount(s.income)} | ${amount(s.expense)} | ${amount(s.net)} | ${s.count} |`);}
  const budgeted=new Set(b.budgets.flatMap(budgetCategories));
  const unassigned=[...b.byCategory].filter(([c])=>!budgeted.has(c)).reduce((n,[,v])=>n+v,0);
  if(unassigned)lines.push('',`未分配至分类预算的消费 ${amount(unassigned)} 元。`);
  lines.push('','## 投资持仓','');
  const end=endOfMonth(m),ps=active(r,'investment').filter(p=>p.asOf<=end);
  const snap=active(r,'assetSnapshot').filter(s=>s.date<=end).sort((a,b)=>b.date.localeCompare(a.date))[0];
  if(snap)lines.push(`最近资产快照 ${snap.date}，净资产 ${amount(snap.netWorthCents)} 元。`,'');
  if(!ps.length)lines.push('此期间暂无持仓快照。');
  for(const p of ps.filter(p=>p.status==='closed'||Math.round(p.valueCents*(p.fx||1))>=100))lines.push(`- ${md(p.name)} · ${p.asOf} · ${p.status==='closed'?'已结束，已实现损益 '+amount(p.realizedPnlCents||0):'持仓市值 '+amount(p.valueCents)} ${p.currency}`);
  lines.push('','## 全部账单（'+tx.length+' 笔）','','| 日期 | 账户 | 方向 | 商户 | 分类 | 金额 | 币种 | 备注 |','|---|---|---|---|---|---:|---|---|');
  for(const t of tx)lines.push('| '+[t.occurredAt?.slice(0,16).replace('T',' ')||t.date,bookName(bookOf(t)),{income:'收入',expense:'支出',transfer:'转账',refund:'退款'}[t.type],t.merchant,t.category,amount(t.amountCents),t.currency,t.note].map(md).join(' | ')+' |');
  ctx.download('有数-'+m+'-月度复盘.md',lines.join('\n'),'text/markdown;charset=utf-8');
 }
 function editIncome(button,kind="income"){
  const m=month(),r=rows(),old=active(r,'fundingPlan').find(p=>p.period==='month'&&p.key===m);
  const original=kind==='expense'?monthlyExpensePlan(r,m):monthlyBudget(r,m).plan;
  const input=document.createElement('input');
  input.id='income-inline';input.type='number';input.min='0';input.step='0.01';input.required=true;
  input.setAttribute('aria-label',kind==='expense'?'支出预算（元）':'预计收入（元）');input.value=(original/100).toFixed(2);
  button.replaceWith(input);input.focus();input.select();
  let finished=false;
  async function commit(){
   if(finished)return;
   if(!input.reportValidity()){input.focus();return;}
   finished=true;
   const value=cents(input.value);
   if(value===original){render();return;}
   const data={...(r.find(p=>p.id===old?.id)?.data||{}),period:'month',key:m,incomeCents:monthlyBudget(r,m).plan,carryIncome:true,[kind==='expense'?'expenseCents':'incomeCents']:value};
   data.goalAmounts??={};
   try{await save([{kind:'fundingPlan',id:old?.id||'income_plan_'+m,version:old?.version||0,data}]);render();}
   catch(e){finished=false;toast(e.message);input.focus();}
  }
  input.onblur=commit;
  input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();commit();}if(e.key==='Escape'){finished=true;render();}};
 }
 function budgetEdit(kind){
  const m=month(),r=rows(),old=kind==='income'?active(r,'fundingPlan').find(p=>p.period==='month'&&p.key===m):savingsYear(r,m).goal;
  const value=kind==='income'?monthlyBudget(r,m).plan:savingsYear(r,m).target;
  modal(kind==='income'?'修改收入预算':'年度储蓄目标',`<form id="flow-budget-form"><label>金额（元）<input required min="${kind==='income'?0:0.01}" step="0.01" type="number" name="amount" value="${value===null?'':(value/100).toFixed(2)}"></label><div class="form-actions"><button type="submit" class="primary">保存</button></div></form>`);
  const form=document.querySelector('#flow-budget-form');form.elements.amount.select();
  form.onsubmit=async e=>{e.preventDefault();const btn=form.querySelector('button');btn.disabled=true;
   try{const v=cents(form.elements.amount.value),data=old?{...r.find(x=>x.id===old.id).data}:{};
    if(kind==='income')Object.assign(data,{period:'month',key:m,goalAmounts:data.goalAmounts||{},incomeCents:v,carryIncome:true});
    else Object.assign(data,{savingsYear:m.slice(0,4),targetCents:v,name:m.slice(0,4)+' 年度储蓄',savedCents:0,purpose:'reserve'});
    await save([{kind:kind==='income'?'fundingPlan':'goal',id:old?.id||(kind==='income'?'income_plan_'+m:'wallet_savings_'+m.slice(0,4)),version:old?.version||0,data}]);close();
   }catch(err){toast(err.message);btn.disabled=false;}
  };
 }
 function reviewQueue(open=false){
  if(open){reviewLimit=45;draft.clear();baseline.clear();checked.clear();reviewBook='';reviewPage=0;reviewReasonMap=suspectReasons(active(rows(),'transaction'));}
  const tx=active(rows(),'transaction').filter(t=>reviewReasonMap.has(t.id)&&(!reviewBook||t.bookId===reviewBook));
  tx.sort((a,b)=>Number(draft.has(a.id))-Number(draft.has(b.id))||b.date.localeCompare(a.date)||base(b)-base(a));
  const choices=t=>[...new Set([t.category,...(t.type==='income'?incomeCategories:categories)])];
  const row=t=>`<div class="queue-line ${draft.has(t.id)?'is-done':''}"><input type="checkbox" data-q-check="${esc(t.id)}" aria-label="选择账单" ${checked.has(t.id)?'checked':''}><div><b>${esc(t.merchant||t.category)}</b><small>${t.date} · ${esc(bookName(t.bookId))} · ${esc(reviewReasonMap.get(t.id))}</small></div><b>${fmt(base(t))}</b><div class="q-fields"><select data-q-type="${esc(t.id)}" aria-label="收支方向">${Object.entries({income:'收入',expense:'支出',refund:'退款',transfer:'转账'}).map(([k,v])=>opt(k,v,draft.get(t.id)?.type??t.type)).join('')}</select><select data-q-tag="${esc(t.id)}" aria-label="修改分类">${choices({...t,type:draft.get(t.id)?.type??t.type}).map(c=>opt(c,c,draft.get(t.id)?.category??t.category)).join('')}</select></div><button data-q-ok="${esc(t.id)}" class="small">${draft.has(t.id)?'✓ 已处理':'分类正确'}</button></div>`;
  reviewPage=Math.max(0,Math.min(reviewPage,Math.ceil(tx.length/reviewLimit)-1));
  modal('待核对收支',`<div class="flow-toolbar"><select id="q-book">${[['','全部账本'],['wechat','微信'],['alipay','支付宝'],['securities','证券账户']].map(([k,l])=>opt(k,l,reviewBook)).join('')}</select><select id="q-bulk"><option value="">批量改分类</option>${[...new Set([...categories,...incomeCategories])].map(c=>opt(c,c,'')).join('')}</select><button data-flow="bulk-ok">所选分类正确</button><button class="primary" data-flow="save-review" ${draft.size?'':'disabled'}>保存 ${draft.size} 笔</button></div><div class="queue-count">${tx.length} 笔 · 已选 ${checked.size} 笔</div>${tx.slice(reviewPage*reviewLimit,(reviewPage+1)*reviewLimit).map(row).join('')||'<p>暂无待核对账单</p>'}<div class="actions"><button data-flow="queue-prev" ${reviewPage?'':'disabled'}>上一页</button><button data-flow="queue-next" ${(reviewPage+1)*reviewLimit<tx.length?'':'disabled'}>下一页</button></div>`,true);
  for(const t of tx.slice(reviewPage*reviewLimit,(reviewPage+1)*reviewLimit))if(!baseline.has(t.id))baseline.set(t.id,t.version);
 }
 function stage(id,c,type){const old=rows().find(r=>r.id===id);if(!old)return;draft.set(id,{category:c??draft.get(id)?.category??old.data.category,type:type??draft.get(id)?.type??old.data.type,version:baseline.get(id)??old.version});checked.delete(id);}
 async function saveReview(btn){
  if(!draft.size||!confirm('确定保存此次修改吗？（'+draft.size+' 笔）'))return;
  btn.disabled=true;
  try{const records=new Map(rows().map(r=>[r.id,r])),stamp=new Date().toISOString();
   await save([...draft].map(([id,d])=>{
    const original=records.get(id).data,data={...original,type:d.type,category:d.category,reviewStatus:'confirmed',categoryReviewedAt:stamp};
    if(d.type!==original.type){
     delete data.fundNature;
     if(d.type!=='transfer'){data.toAccountId='';delete data.internalWithinAccount;}
     if(d.type!=='refund')delete data.refundOf;
     if(!['refund','expense'].includes(d.type))delete data.expenseScope;
    }
    return {id,kind:'transaction',version:d.version,data};
   }));
   draft.clear();checked.clear();close();toast('已保存');
  }catch(e){toast(e.message);btn.disabled=false;}
 }
 document.addEventListener('change',e=>{
  const t=e.target;
  if(t.id==='q-book'){reviewBook=t.value;reviewPage=0;reviewQueue();}
  if(t.dataset.qCheck){if(t.checked)checked.add(t.dataset.qCheck);else checked.delete(t.dataset.qCheck);const c=document.querySelector('.queue-count');if(c)c.textContent=c.textContent.replace(/已选 \d+ 笔/,'已选 '+checked.size+' 笔');}
  if(t.dataset.qType){stage(t.dataset.qType,undefined,t.value);reviewQueue();}
  if(t.dataset.qTag){stage(t.dataset.qTag,t.value);reviewQueue();}
  if(t.id==='q-bulk'&&t.value){for(const id of [...checked])stage(id,t.value);reviewQueue();}
 });
 document.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.markReview){
   const old=rows().find(r=>r.id===b.dataset.markReview);if(!old)return;
   try{const data={...old.data,reviewStatus:'pending'};delete data.categoryReviewedAt;await save([{id:old.id,version:old.version,kind:'transaction',data}]);render();toast('已标待核对');}catch(err){toast(err.message);}return;
  }
  if(b.dataset.adjustBudget){
   const line=rows().find(r=>r.id===b.dataset.adjustBudget);
   if(line){const same=line.data.month===month();ctx.edit('budget',same?line.id:undefined,{...line.data,month:month()});}
   return;
  }
  if(b.dataset.qOk){stage(b.dataset.qOk);reviewQueue();return;}
  if(b.dataset.budgetBills||b.dataset.budgetChange){
   const r=rows(),m=month(),lines=monthlyBudget(r,m),id=b.dataset.budgetBills||b.dataset.budgetChange,line=lines.budgets.find(l=>l.id===id);if(!line)return;
   if(b.dataset.budgetBills)bills(line.name||line.category,lines.current.filter(t=>budgetCategories(line).includes(t.category)&&['expense','refund'].includes(t.type)));
   else{const p=comparisonDays(r,m,today()),g=compareBudgets(r,[line],p).get(id);modal(esc(line.name||line.category)+' · 同期变化',p.days.length?[['current',m],['previous',p.previous]].map(([k,d])=>`<h3>${d} · ${fmt(g[k+'Total'])}</h3>${ctx.table(g[k],Infinity,'amount')}`).join(''):'<p>同期记录不足</p>',true);}
   return;
  }
  switch(b.dataset.flow){
   case 'budget-analysis':budgetAnalysis=true;render();break;
   case 'budget-overview':budgetAnalysis=false;render();break;
   case 'income':case 'expense':editIncome(b,b.dataset.flow);break;
   case 'savings':budgetEdit('savings');break;
   case 'export-month':exportMonth();break;
   case 'queue':reviewQueue(true);break;
   case 'bulk-ok':for(const id of [...checked])stage(id);reviewQueue();break;
   case 'save-review':await saveReview(b);break;
   case 'queue-prev':reviewPage--;reviewQueue();break;
   case 'queue-next':reviewPage++;reviewQueue();break;
   case 'account-all':accountMode='all';showConsumption=false;render();break;
   case 'account-each':accountMode='each';showConsumption=false;render();break;
   case 'consumption':showConsumption=!showConsumption;render();break;
   case 'rank-next':rankPage++;render();break;
   case 'rank-prev':rankPage=Math.max(0,rankPage-1);render();break;
  }
 });
 return {budgetView,reviewQueue,bills,get accountMode(){return accountMode;},get showConsumption(){return showConsumption;},get rankPage(){return rankPage;},resetRank(){rankPage=0;}};
}
