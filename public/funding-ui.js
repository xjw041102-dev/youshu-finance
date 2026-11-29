import {comparisonDays,compareBudgets} from './budget-comparison.js';
import {budgetTransactions} from './budget-details.js';
import {budgetProgress,budgetGroupProgress} from './budget-progress.js';
import {assetPie} from './asset-pie.js';
import {active,day,month,cents,money,base,budgetCategories,bookName} from './domain.js';
import {purposeNames,assetNames,palette,goalBalance,goalMonthly,requiredMonthly,sources,allocatedTo,allocationTotals,fundingBudget,monthsOf,assetTree,purposeTree,investmentAllocation} from './funding.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const options=(items,v)=>items.map(([k,n])=>`<option value="${esc(k)}" ${String(k)===String(v)?'selected':''}>${esc(n)}</option>`).join('');
const input=(label,name,value='',type='text',attrs='')=>`<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${attrs}></label>`;
const select=(label,name,items,value)=>`<label>${label}<select name="${name}">${options(items,value)}</select></label>`;
const amount=n=>(n/100).toFixed(2);
const button=(action,label,attrs='',cls='')=>`<button type="button" class="${cls}" data-funding="${action}" ${attrs}>${label}</button>`;
export function createFundingUI(ctx){
 const {getRows,fmt,modal,close,persist,render,edit}=ctx;
 let assetMode='class',homeMode='class',path=[],homePath=[],scope='',trial=0;
 let budgetContext={period:'month',key:ctx.getMonth(),bookId:''};
 const currentMonth=()=>ctx.getMonth();
 const detailAttr=(kind,id)=>`data-budget-detail="${esc(JSON.stringify({kind,id}))}"`;
 const detailTitle=(name,kind,id)=>`<button type="button" class="budget-detail-title" ${detailAttr(kind,id)} aria-label="查看${esc(name)}明细">${esc(name)} <span aria-hidden="true">↗</span></button>`;
 function form(title,action,body,attrs=''){modal(title,`<form id="funding-form" data-funding-form="${action}" ${attrs}><div class="form-grid">${body}</div><div class="error" id="funding-error" role="alert"></div><div class="form-actions">${button('close','取消')}<button class="primary" type="submit">保存</button></div></form>`);}
 function editGoal(id){const g=active(getRows(),'goal').find(g=>g.id===id)||{},m=currentMonth();form(id?'编辑资金目标':'新建资金目标','goal',
 input('目标名称','name',g.name||'','text','required maxlength="100"')+select('资金用途','purpose',Object.entries(purposeNames),g.purpose||'reserve')+
 input('目标金额（元）','target',g.targetCents?amount(g.targetCents):'','number','min="0.01" step="0.01" placeholder="长期投资可留空"')+input('使用日期','deadline',g.deadline||'','date')+
 input('开始月份','startMonth',g.startMonth||m,'month','required')+input('月度计划生效月份','effectiveMonth',m,'month','required')+
 input('每月计划投入（元）','monthly',g.id?amount(goalMonthly(g,m)):'','number','min="0" step="0.01" placeholder="留空按目标缺口计算"')+
 input('暂停投入起始月份','pausedFrom',g.pausedFrom||'','month')+input('备注','note',g.note||'','text','maxlength="1200"'),`data-id="${esc(id||'')}" data-version="${g.version||0}"`);}
 function fundingForm(goalId,eventId){const rows=getRows(),e=active(rows,'goalFunding').find(e=>e.id===eventId)||{},goal=active(rows,'goal').find(g=>g.id===(goalId||e.goalId));if(!goal)throw Error('目标不存在');
 const available=sources(rows).map(s=>[s.kind+':'+s.id,`${s.name} · 可分配 ${fmt(Math.max(0,s.value-allocatedTo(rows,s.kind,s.id)))}`]);
 if(!available.length)throw Error('请先补充账户余额或持仓');
 const txs=active(rows,'transaction').filter(t=>['income','transfer','expense'].includes(t.type)).sort((a,b)=>b.date.localeCompare(a.date));
 form(goal.name+' · 资金记录','funding',select('记录类型','type',[['contribution','本期新增投入'],['opening','分配已有资金'],['withdrawal','撤回预留'],['spend','目标支出']],e.type||'contribution')+
 select('资金来源','source',available,e.sourceId?e.sourceKind+':'+e.sourceId:available[0][0])+input('日期','date',e.date||day(),'date',`required min="1900-01-01" max="${day()}"`)+input('金额（元）','amount',e.amountCents?amount(e.amountCents):'','number','required min="0.01" step="0.01"')+
 `<label class="full">关联已有流水（可选）<input name="transactionSearch" placeholder="搜索日期、商户或金额" autocomplete="off"><select name="transactionId">${options([['','不关联'],...txs.filter((t,i)=>i<200||t.id===e.transactionId).map(t=>[t.id,`${t.date} · ${t.merchant||t.category||'转账'} · ${money(base(t))}`])],e.transactionId||'')}</select></label>`+
 input('备注','note',e.note||'','text','maxlength="1200"'),`data-goal="${esc(goal.id)}" data-id="${esc(eventId||'')}" data-version="${e.version||0}"`);
 const f=document.querySelector('#funding-form'),all=[{value:'',text:'不关联'},...txs.map(t=>({value:t.id,text:`${t.date} · ${t.merchant||t.category||'转账'} · ${money(base(t))}`}))];f.elements.transactionSearch.addEventListener('input',()=>{const selected=f.elements.transactionId.value,term=f.elements.transactionSearch.value.toLowerCase();f.elements.transactionId.innerHTML=options(all.filter(o=>!o.value||o.value===selected||o.text.toLowerCase().includes(term)).slice(0,201).map(o=>[o.value,o.text]),selected);});
 }
 function moveForm(goalId){const rows=getRows(),g=active(rows,'goal').find(g=>g.id===goalId),src=sources(rows),events=active(rows,'goalFunding').filter(e=>e.goalId===goalId),reserved=s=>events.filter(e=>e.sourceKind===s.kind&&e.sourceId===s.id).reduce((n,e)=>n+(['withdrawal','spend','moveOut'].includes(e.type)?-1:1)*e.amountCents,0);const from=src.filter(s=>reserved(s)>0);if(!from.length)throw Error('该目标暂无可调整资金');form('调整资金位置','move',select('原资金位置','from',from.map(s=>[s.kind+':'+s.id,s.name+' · 已预留 '+fmt(reserved(s))]),from[0].kind+':'+from[0].id)+select('新资金位置','to',src.map(s=>[s.kind+':'+s.id,s.name]),'')+input('金额（元）','amount','','number','required min="0.01" step="0.01"')+input('日期','date',day(),'date',`required max="${day()}"`),`data-goal="${esc(goalId)}"`);}
 function planForm(period,key){const rows=getRows(),p=active(rows,'fundingPlan').find(p=>p.period===period&&p.key===key),s=fundingBudget(rows,period,key);form((period==='year'?'年度':'月度')+'资金安排','plan',
 input('预计可安排收入（元）','income',p?amount(p.incomeCents):s.hasIncomePlan?amount(s.incomePlan):'','number','required min="0" step="0.01"')+
 s.goals.map(g=>input(esc(g.name)+'（元）','goal_'+g.id,amount(g.planned),'number','required min="0" step="0.01"')).join(''),`data-period="${period}" data-key="${key}" data-id="${p?.id||''}" data-version="${p?.version||0}"`);}
 function fundingHistory(g){const events=active(getRows(),'goalFunding').filter(e=>e.goalId===g.id).sort((a,b)=>b.date.localeCompare(a.date)),src=new Map(sources(getRows()).map(s=>[s.kind+':'+s.id,s.name]));return `<details class="funding-history"><summary>资金记录 · ${events.length}</summary>${g.savedCents?`<div class="list-line">未关联预留 <b>${fmt(g.savedCents)}</b></div>`:''}${events.map(e=>`<div class="funding-event"><div><b>${esc(({opening:'已有资金',contribution:'新增投入',withdrawal:'撤回',spend:'目标支出',moveIn:'资金移入',moveOut:'资金移出'})[e.type])}</b><span class="subtext">${e.date} · ${esc(src.get(e.sourceKind+':'+e.sourceId))}</span></div><strong>${['withdrawal','spend','moveOut'].includes(e.type)?'−':'+'}${fmt(e.amountCents)}</strong>${e.moveId?'':button('edit-funding','编辑',`data-id="${e.id}"`,'link small')}${button('delete-funding','删除',`data-id="${e.id}"`,'link small')}</div>`).join('')}</details>`;}
 function goalsView(){const rows=getRows(),goals=active(rows,'goal'),m=currentMonth(),s=fundingBudget(rows,'month',m),a=allocationTotals(rows);return `<div class="page-intro"><h2>资金目标</h2><div class="actions"><input type="month" id="funding-month" aria-label="目标预算月份" value="${m}">${button('new-goal','新建目标','','primary')}</div></div><div class="balance-strip"><div><span>已预留</span><strong>${fmt(a.reserved)}</strong></div><div><span>尚未分配</span><strong class="${a.available<0?'negative':''}">${fmt(a.available)}</strong></div><div><span>本月计划投入</span><strong>${fmt(s.savingPlan+s.investmentPlan)}</strong></div><div><span>本月实际净投入</span><strong>${fmt(s.actualContributions)}</strong></div></div>${a.over?`<div class="notice">预留超额 ${fmt(a.over)}</div>`:''}<div class="goal-grid">${goals.map(g=>{const balance=goalBalance(rows,g.id),required=requiredMonthly(g,balance,m),line=s.goals.find(x=>x.id===g.id);return `<section class="card funded-goal" style="--goal-color:${palette[Object.keys(purposeNames).indexOf(g.purpose||'short')]}"><div class="card-heading"><span class="badge">${purposeNames[g.purpose||'short']}</span>${button('edit-goal','编辑',`data-id="${g.id}"`,'link small')}</div><h3>${esc(g.name)}</h3><div class="goal-numbers"><strong>${fmt(balance)}</strong><span>${g.targetCents?' / '+fmt(g.targetCents):'持续积累'}</span></div>${g.targetCents?`<div class="bar"><i style="width:${Math.max(0,Math.min(100,balance/g.targetCents*100))}%"></i></div>`:''}<div class="goal-facts"><span>本月计划 <b>${fmt(line.planned)}</b></span><span>实际净投入 <b>${fmt(line.actual)}</b></span>${g.deadline?`<span>使用日期 <b>${g.deadline}</b></span>`:''}${required!==null?`<span>当前每月需补 <b>${fmt(required)}</b></span>`:''}</div><div class="actions">${button('fund-goal','记录投入 / 取用',`data-id="${g.id}"`,'primary')}${button('move','调整资金位置',`data-id="${g.id}"`,'small')}${g.purpose==='investment'?button('goal-invest','查看投资配置',`data-id="${g.id}"`):''}</div>${fundingHistory(g)}</section>`;}).join('')||'<section class="card empty"><strong>创建第一个资金目标</strong></section>'}</div>`;}
 function flatDonut(items,label){const root={name:label,children:items.filter(i=>i.value>0).map(i=>({...i,children:[]}))};root.value=root.children.reduce((s,c)=>s+c.value,0);return donut(root,[],false,false);}
 function progressBar(p,label){return `<div class="budget-meter" role="progressbar" aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p.width)}" aria-valuetext="${p.percent===null?'未设额度':p.percent+'%'}"><i style="width:${p.width}%"></i></div>`;}
 let comparison;
 function changeText(group){
  const delta=group.currentTotal-group.previousTotal;
  return delta===0?'持平':(delta>0?'多花 ':'少花 ')+fmt(Math.abs(delta));
 }
 function snapshotView(budgets,rows,key,bookId){
  const period=comparisonDays(rows,key,day(),bookId);
  const groups=compareBudgets(rows,budgets,period,bookId);
  comparison={period,groups,budgets};
  if(!budgets.length)return '';
  const priority=['餐饮','交通','订阅','购物'];
  const sorted=[...priority.map(c=>budgets.find(b=>b.category===c)).filter(Boolean),...budgets.filter(b=>!priority.includes(b.category))];
  const tiles=sorted.slice(0,4).map(b=>{
   const p=budgetProgress(b.used,b.amountCents),name=esc(b.name||b.category);
   return `<article class="budget-glance-tile budget-state-${p.state}">
    <button type="button" class="link glance-usage" ${detailAttr('budget',b.id)} aria-label="查看${name}预算明细">
     <span class="glance-heading"><strong>${name}</strong><small>${p.label}</small></span>
     <strong class="glance-remaining">${p.remaining<0?'超出':'剩余'} ${fmt(Math.abs(p.remaining))}</strong>
     <span class="glance-limit">已用 ${fmt(b.used)} / ${fmt(b.amountCents)}</span><span class="glance-percent">${p.percent===null?'':p.percent+'%'}</span>${progressBar(p,name)}
    </button>
    <button class="link glance-change" data-budget-compare="${esc(b.id)}" ${period.days.length?'':'disabled'}>${period.days.length?'较上月同期'+changeText(groups.get(b.id))+' ↗':'同期记录不足'}</button></article>`;
  }).join('');
  const others=sorted.slice(4).filter(b=>b.used>b.amountCents).map(b=>`<button class="link" ${detailAttr('budget',b.id)}>${esc(b.name||b.category)}超出 ${fmt(b.used-b.amountCents)} ↗</button>`).join('');
  const numbers=period.days.map(Number);
  const dates=!numbers.length?'同期记录不足':numbers.every((n,i)=>n===numbers[0]+i)?
    (numbers.length===1?numbers[0]:numbers[0]+'–'+numbers.at(-1))+' 日可比':'同期可比 '+numbers.length+' 天';
  return `<section class="budget-glance" aria-label="分类预算"><header><h2>${key} 分类预算</h2><button class="link" data-budget-changes>全部分类变化 ↗</button></header><div class="glance-grid">${tiles}</div><div class="glance-foot"><span>${dates}</span>${others}</div></section>`;
 }
 function compareDetails(id){
  if(!comparison)return;
  const {groups,period,budgets}=comparison;
  const b=budgets.find(b=>b.id===id),group=groups.get(id);
  const dates='两月对比日期 · '+period.days.map(Number).join('、')+' 日';
  if(!b){
   const ordered=[...budgets].sort((a,b)=>{
    const size=id=>Math.abs(groups.get(id).currentTotal-groups.get(id).previousTotal);
    return size(b.id)-size(a.id);
   });
   modal('全部分类变化',period.days.length?`<p>${esc(period.previous)} → ${esc(period.month)} · ${dates}</p>`+ordered.map(b=>`<button class="link glance-summary" data-budget-compare="${esc(b.id)}"><strong>${esc(b.name||b.category)}</strong><span>${changeText(groups.get(b.id))} ↗</span></button>`).join(''):'<div class="empty-chart">两个月暂无共同核齐的日期</div>');return;
  }
  const periods=[['current',period.month],['previous',period.previous]].map(([side,m])=>`<h3>${m} · ${fmt(group[side+'Total'])}</h3>${group[side].map(t=>`<div class="list-line"><div class="grow"><strong>${esc(t.merchant||t.category)}</strong><span class="subtext">${esc(t.date)} · ${esc(bookName(t.bookId))}</span></div><b>${t.type==='refund'?'退款 ':''}${fmt(base(t))}</b></div>`).join('')||'<p>此期间无记录</p>'}`).join('');
  modal(esc(b.name||b.category)+' · 同期变化',`<p>${dates} · ${changeText(group)}</p>${periods}`,true);
 }
 function budgetRow(b){const p=budgetProgress(b.used,b.amountCents),name=b.name||b.category;return `<div class="budget-usage-row budget-state-${p.state} budget-detail-surface" ${detailAttr('budget',b.id)}><div class="budget-usage-heading"><strong>${detailTitle(name,'budget',b.id)}</strong><span class="budget-state-label">${p.label}</span><button class="link small" data-edit="${b.id}">调整${b.inherited?'年度':''}</button></div><div class="budget-usage-amounts"><span>已用 <b>${fmt(b.used)}</b> / ${fmt(b.amountCents)}</span><strong>${p.remaining<0?'超出':'剩余'} ${fmt(Math.abs(p.remaining))}</strong></div><div class="budget-progress-caption"><span>预算使用</span><b>${p.percent===null?'未设额度':p.percent+'%'}</b></div>${progressBar(p,name+'预算使用')}</div>`;}
 function goalProgressRow(g){const percent=g.planned>0?Math.max(0,Math.round(g.actual/g.planned*1000)/10):null,p={percent,width:percent===null?0:Math.min(100,percent)},done=g.planned>0&&g.actual>=g.planned;return `<div class="budget-usage-row ${done?'goal-progress-done':'goal-progress-pending'} budget-detail-surface" ${detailAttr('goal',g.id)}><div class="budget-usage-heading"><strong>${detailTitle(g.name,'goal',g.id)}</strong><span class="budget-state-label">${done?'已完成':g.planned>0?'进行中':'未设计划'}</span>${button('fund-goal','记录',`data-id="${g.id}"`,'link small')}</div><div class="budget-usage-amounts"><span>已投入 <b>${fmt(g.actual)}</b> / ${fmt(g.planned)}</span><strong>${done?'超额完成':'待投入'} ${fmt(Math.abs(g.planned-g.actual))}</strong></div><div class="budget-progress-caption"><span>目标完成</span><b>${percent===null?'—':percent+'%'}</b></div>${progressBar(p,g.name+'目标完成')}</div>`;}
 function budgetView(period,key,bookId='',s){
 budgetContext={period,key,bookId};
 s??=fundingBudget(ctx.getAnalysisRows?.()||getRows(),period,key,bookId);
 const groups=[['fixed','必要消费'],['flex','自由消费'],['saving','目标储蓄'],['investment','长期投资']];
 const figures=groups.map(([k,name])=>({name,detail:{kind:'group',id:k},color:palette[groups.findIndex(x=>x[0]===k)],value:k==='saving'?s.savingPlan:k==='investment'?s.investmentPlan:s.budgets.filter(b=>(k==='fixed'?b.group!=='flex':b.group==='flex')).reduce((a,b)=>a+b.amountCents,0)}));
 return `${!bookId?`<section class="card funding-budget"><div class="card-heading"><h3>${period==='year'?'年度':'本月'}资金安排</h3>${button('plan','调整收入与目标预算',`data-period="${period}" data-key="${key}"`,'primary')}</div><div class="funding-summary"><div><span>预计收入</span><b>${s.hasIncomePlan?fmt(s.incomePlan):'待设置'}</b></div><div><span>实际收入</span><b>${fmt(s.actualIncome)}</b></div><div><span>已安排</span><b>${fmt(s.planned)}</b></div><div><span>${s.left<0?'资金缺口':'未分配收入'}</span><b class="${s.left<0?'negative':'positive'}">${s.hasIncomePlan?fmt(Math.abs(s.left)):'—'}</b></div></div>${flatDonut([...figures,...(s.hasIncomePlan&&s.left>0?[{name:'未分配',color:'#a1a9b2',value:s.left,detail:{kind:'unassigned',id:''}}]:[])],'预算分配')}<div class="funding-summary compact"><span>实际消费 <b>${fmt(s.actualSpend)}</b></span><span>目标实际净投入 <b>${fmt(s.actualContributions)}</b></span><span>已收 bonus <b>${fmt(s.bonus)}</b></span></div></section>`:''}<div class="actions section-space"><button class="primary" data-action="add-budget">添加消费预算</button>${button('new-goal','添加资金目标')}<button data-action="add-recurring">添加周期账单</button></div><div class="budget-funding-grid section-space">${groups.filter(([k])=>!bookId||['fixed','flex'].includes(k)).map(([k,name],index)=>{
 const goal=['saving','investment'].includes(k),gs=s.goals.filter(g=>k==='investment'?g.purpose==='investment':g.purpose!=='investment'),bs=s.budgets.filter(b=>k==='fixed'?b.group!=='flex':b.group==='flex'),p=goal?null:budgetGroupProgress(bs);
 return `<section class="card budget-usage-card budget-detail-surface ${goal?'goal-budget-card':`budget-state-${p.state}`}" style="--goal-color:${palette[index]}" ${detailAttr('group',k)}><div class="card-heading"><h3>${detailTitle(name,'group',k)}</h3>${goal?'':`<span class="budget-state-label">${p.label}</span>`}<b>${fmt(figures[index].value)}</b></div>${goal?'':`<div class="budget-progress-caption"><span>合计已用 ${fmt(bs.reduce((n,b)=>n+b.used,0))}</span><b>${p.percent===null?'—':p.percent+'%'}</b></div>${progressBar(p,name+'合计预算使用')}`}<div class="budget-usage-list">${goal?gs.map(goalProgressRow).join('')||'<div class="empty-chart">暂无目标</div>':bs.map(budgetRow).join('')||'<div class="empty-chart">暂无消费预算</div>'}</div></section>`;
 }).join('')}</div>`;
 }
 function donut(root,steps,isHome=false,interactive=true){if(interactive)return assetPie(root,steps,fmt,isHome);let at=root;const valid=[];for(const name of steps){const next=at.children.find(c=>c.name===name);if(!next)break;at=next;valid.push(name);}if(!at.value)return '<div class="empty-chart">'+(root.name==='预算分配'?'尚未安排预算':'暂无已知资产')+'</div>';const items=at.children.length?at.children:[at],total=items.reduce((s,c)=>s+c.value,0);let angle=-Math.PI/2;
 const code=p=>esc(JSON.stringify(p));const attr=(i,c)=>interactive?`data-ring-path="${code([...valid,c.name])}" data-ring-home="${isHome}" data-ring-leaf="${c.children.length?'':esc(c.id||'')}" data-ring-kind="${esc(c.kind||'')}"`:c.detail?detailAttr(c.detail.kind,c.detail.id):'';
 const slices=items.map((c,i)=>{const size=c.value/total*Math.PI*2,from=angle;angle+=size;const point=a=>[150+110*Math.cos(a),150+110*Math.sin(a)].join(' ');const d=size>Math.PI*2-0.00001?'M150 40 A110 110 0 1 1 150 260 A110 110 0 1 1 150 40 Z':`M150 150 L${point(from)} A110 110 0 ${size>Math.PI?1:0} 1 ${point(angle)} Z`;return `<path d="${d}" fill="${c.color||palette[i%palette.length]}" ${attr(i,c)} ${interactive||c.detail?'tabindex="0" role="button"':''} aria-label="${esc(c.name)} ${esc(fmt(c.value))} ${(c.value/total*100).toFixed(1)}%"><title>${esc(c.name)} · ${esc(fmt(c.value))} · ${(c.value/total*100).toFixed(1)}%</title></path>`;}).join('');
 return `<div class="ring-breadcrumb">${interactive&&valid.length?button('ring-back','← 返回',`data-home="${isHome}"`,'link small'):''}<strong>${esc(at.name)}</strong></div><div class="asset-ring-layout"><svg class="asset-ring" viewBox="0 0 300 300" aria-label="${esc(at.name)}构成">${slices}<circle cx="150" cy="150" r="72" fill="white" pointer-events="none"/><text x="150" y="143" text-anchor="middle" class="ring-caption">${esc(at.name)}</text><text x="150" y="169" text-anchor="middle" class="ring-total">${esc(fmt(total))}</text></svg><div class="asset-ring-legend">${items.map((c,i)=>`<button type="button" ${attr(i,c)}><i style="background:${c.color||palette[i%palette.length]}"></i><span>${esc(c.name)}</span><b>${(c.value/total*100).toFixed(1)}%</b><small>${esc(fmt(c.value))}${interactive&&c.children.length?' ›':''}</small></button>`).join('')}</div></div>`;
 }
 function assetsPanel(isHome=false,accountId=''){
 const root=assetTree(getRows(),accountId,'class');
 return `<section class="card section-space assets-composition"><h3>资产构成</h3>${assetPie(root,isHome?homePath:path,fmt,isHome)}</section>`;
 }
 function allocationForm(){const a=investmentAllocation(getRows(),scope);form('目标资产配比','allocation',Object.entries(assetNames).map(([k,n])=>input(n+'（%）',k,(a.plan?.weights[k]||0)/100,'number','required min="0" max="100" step="0.01"')).join(''),`data-scope="${esc(scope)}" data-id="${a.plan?.id||''}" data-version="${a.plan?.version||0}"`);}
 function investmentPanel(){const rows=getRows(),a=investmentAllocation(rows,scope,trial),accounts=active(rows,'account').filter(a=>a.type!=='debt'),goals=active(rows,'goal').filter(g=>g.purpose==='investment');return `<section class="card section-space allocation-panel"><div class="card-heading"><h3>目标配比与新增投入</h3>${button('allocation','设置目标配比')}</div><div class="filters"><label>配置范围 <select id="allocation-scope">${options([['','全部资产'],...goals.map(g=>['goal:'+g.id,g.name]),...accounts.map(a=>[a.id,a.name])],scope)}</select></label><label>本次新增投入（元）<input id="allocation-trial" type="number" min="0" step="0.01" value="${amount(trial)}"></label>${button('trial','试算')}</div>${a.plan?`<div class="table-wrap"><table><thead><tr><th>资产类别</th><th class="num">当前金额</th><th class="num">当前 / 目标</th><th class="num">配置差额</th><th class="num">本次分配</th><th class="num">投入后占比</th></tr></thead><tbody>${a.groups.filter(g=>g.value||g.weight).map(g=>`<tr><td><span class="asset-class-dot" style="background:${palette[Object.keys(assetNames).indexOf(g.key)]}"></span>${g.name}</td><td class="num">${fmt(g.value)}</td><td class="num">${a.total?(g.value/a.total*100).toFixed(1):'0'}% / ${g.weight/100}%</td><td class="num ${g.delta>0?'positive':'negative'}">${g.delta>=0?'+':''}${fmt(g.delta)}</td><td class="num">${fmt(g.buy)}</td><td class="num">${a.final?((g.value+g.buy)/a.final*100).toFixed(1):'0'}%</td></tr>`).join('')}</tbody></table></div>`:'<div class="empty-chart">尚未设置目标配比</div>'}${scope.startsWith('goal:')?`<div class="actions section-space">${button('fund-goal','记录实际投入',`data-id="${esc(scope.slice(5))}"`,'primary')}</div>`:''}</section>`;}
 function showBudgetDetails({kind,id}){
  const rows=ctx.getAnalysisRows?.()||getRows(),s=fundingBudget(rows,budgetContext.period,budgetContext.key,budgetContext.bookId),names={fixed:'必要消费',flex:'自由消费',saving:'目标储蓄',investment:'长期投资'};
  const goal=kind==='goal'||kind==='group'&&['saving','investment'].includes(id);
  const bs=kind==='budget'?s.budgets.filter(b=>b.id===id):kind==='group'?s.budgets.filter(b=>id==='flex'?b.group==='flex':b.group!=='flex'):[];
  const gs=s.goals.filter(g=>kind==='goal'?g.id===id:id==='investment'?g.purpose==='investment':g.purpose!=='investment');
  const title=kind==='budget'?(bs[0]?.name||bs[0]?.category||'预算'):kind==='goal'?(gs[0]?.name||'目标'):names[id]||'未分配';
  let list=[],summary='';
  if(goal){const ids=new Set(gs.map(g=>g.id)),months=new Set(monthsOf(budgetContext.period,budgetContext.key)),tx=new Map(active(rows,'transaction').map(t=>[t.id,t]));
   list=active(rows,'goalFunding').filter(e=>ids.has(e.goalId)&&months.has(e.date.slice(0,7))&&['contribution','withdrawal'].includes(e.type)).sort((a,b)=>b.amountCents-a.amountCents||b.date.localeCompare(a.date)).map(e=>({id:e.id,name:tx.get(e.transactionId)?.merchant||gs.find(g=>g.id===e.goalId)?.name,category:e.type==='contribution'?'投入':'取回',date:e.date,value:e.amountCents,credit:e.type==='withdrawal',action:button('edit-funding','查看',`data-id="${esc(e.id)}"`,'link small')}));
   summary=`实际净投入 ${fmt(list.reduce((n,e)=>n+(e.credit?-1:1)*e.value,0))}`;
  }else{
   const tx=budgetTransactions(rows,{...budgetContext,categories:[...new Set(bs.flatMap(budgetCategories))]});
   list=tx.map(t=>({id:t.id,name:t.merchant||t.category,category:t.category,date:t.date,book:bookName(t.bookId),value:base(t),credit:t.type==='refund',action:`<button class="link small" data-edit="${esc(t.id)}">查看</button>`}));
   summary=`净开销 ${fmt(tx.reduce((n,t)=>n+(t.type==='refund'?-1:1)*base(t),0))}`;
  }
  modal(title+' · 明细',`<div class="budget-detail-summary"><span>${esc(budgetContext.key)}${budgetContext.bookId?' · '+esc(bookName(budgetContext.bookId)):''}</span><strong>${summary}</strong><span>${list.length} 笔 · 金额从大到小</span></div>${list.length?`<div class="table-wrap budget-detail-table"><table><thead><tr><th>交易</th><th>分类</th><th>日期</th><th class="num">金额</th><th></th></tr></thead><tbody>${list.map(t=>`<tr><td><strong>${esc(t.name)}</strong>${t.book?`<span class="subtext">${esc(t.book)}</span>`:''}</td><td>${esc(t.category)}${t.credit&&!goal?' · 退款':''}</td><td>${esc(t.date)}</td><td class="num ${t.credit?'positive':''}">${t.credit?'+':'−'}${fmt(t.value)}</td><td>${t.action}</td></tr>`).join('')}</tbody></table></div>`:'<div class="empty-chart">当前范围暂无关联记录</div>'}`,true);
 }
 document.addEventListener('click',async e=>{
  const compare=e.target.closest('[data-budget-compare],[data-budget-changes]');
  if(compare){compareDetails(compare.dataset.budgetCompare);return;}
  const detail=e.target.closest('[data-budget-detail]');if(detail&&!e.target.closest('[data-edit],[data-funding]')){showBudgetDetails(JSON.parse(detail.dataset.budgetDetail));return;}
  const ring=e.target.closest('[data-ring-path]');if(ring){const isHome=ring.dataset.ringHome==='true',leaf=ring.dataset.ringLeaf;if(leaf){if(ring.dataset.ringKind==='goal')editGoal(leaf);else edit(ring.dataset.ringKind,leaf);return;}const next=JSON.parse(ring.dataset.ringPath);if(isHome)homePath=next;else path=next;render();return;}
  const b=e.target.closest('[data-funding]');if(!b)return;try{const action=b.dataset.funding;
   if(action==='close')return close();if(action==='new-goal')return editGoal();if(action==='edit-goal')return editGoal(b.dataset.id);if(action==='fund-goal')return fundingForm(b.dataset.id);if(action==='edit-funding')return fundingForm(null,b.dataset.id);
   if(action==='delete-funding'){const r=getRows().find(r=>r.id===b.dataset.id);if(confirm('删除这条目标资金记录？'))await persist((r.data.moveId?getRows().filter(x=>x.kind==='goalFunding'&&!x.deleted&&x.data.moveId===r.data.moveId):[r]).map(x=>({kind:x.kind,id:x.id,data:x.data,deleted:true,version:x.version})));render();return;}
   if(action==='move')return moveForm(b.dataset.id);if(action==='plan')return planForm(b.dataset.period,b.dataset.key);if(action==='allocation')return allocationForm();
   if(action==='trial'){trial=cents(document.querySelector('#allocation-trial').value);if(trial<0)throw Error('投入金额不能为负');render();return;}
   if(action==='goal-invest'){scope='goal:'+b.dataset.id;ctx.navigate('investments');return;}
   if(action==='ring-back'){if(b.dataset.home==='true')homePath.pop();else path.pop();render();}
  }catch(err){ctx.toast(err.message);}
 });
 document.addEventListener('keydown',e=>{if(['Enter',' '].includes(e.key)&&e.target.matches('path[data-ring-path],path[data-budget-detail]')){e.preventDefault();e.target.dispatchEvent(new MouseEvent('click',{bubbles:true}));}});
 document.addEventListener('change',e=>{const t=e.target;if(t.dataset.ringMode!==undefined){if(t.dataset.ringMode==='true'){homeMode=t.value;homePath=[];}else{assetMode=t.value;path=[];}render();}if(t.id==='allocation-scope'){scope=t.value;render();}if(t.id==='funding-month'){ctx.setMonth(t.value);render();}
  if(t.name==='transactionId'&&t.form?.id==='funding-form'){const tx=active(getRows(),'transaction').find(x=>x.id===t.value);if(tx){t.form.elements.date.value=tx.date;t.form.elements.amount.value=amount(base(tx));t.form.elements.type.value=tx.type==='expense'?'spend':'contribution';const id=tx.type==='transfer'?tx.toAccountId:tx.accountId;const o=[...t.form.elements.source.options].find(o=>o.value==='account:'+id);if(o)t.form.elements.source.value=o.value;}}
 });
 document.addEventListener('submit',async e=>{if(e.target.id!=='funding-form')return;e.preventDefault();const formEl=e.target,f=Object.fromEntries(new FormData(formEl)),action=formEl.dataset.fundingForm,buttonEl=formEl.querySelector('[type=submit]');buttonEl.disabled=true;try{const rows=getRows(),old=rows.find(r=>r.id===formEl.dataset.id),m=currentMonth();let data,kind,id=old?.id;
  if(action==='move'){const moveId=crypto.randomUUID(),ops=[['moveOut',f.from],['moveIn',f.to]].map(([type,source])=>{const i=source.indexOf(':');return {kind:'goalFunding',data:{goalId:formEl.dataset.goal,type,sourceKind:source.slice(0,i),sourceId:source.slice(i+1),date:f.date,amountCents:cents(f.amount),moveId},version:0};});await persist(ops);close();render();ctx.toast('已调整资金位置');return;}
  if(action==='goal'){kind='goal';const start=f.startMonth,effective=f.effectiveMonth;if(effective<start)throw Error('计划生效月份不能早于目标开始月份');data={...old?.data,name:f.name.trim(),purpose:f.purpose,targetCents:f.target?cents(f.target):0,savedCents:old?.data.savedCents||0,deadline:f.deadline,startMonth:start,pausedFrom:f.pausedFrom,note:f.note};if(!data.targetCents&&data.purpose!=='investment')throw Error('请填写目标金额');const monthly=f.monthly!==''?cents(f.monthly):requiredMonthly(data,old?goalBalance(rows,id):0,effective);if(monthly===null)throw Error('请填写每月投入，或填写目标金额和日期');data.schedules=[...(old?.data.schedules||[]).filter(s=>s.startMonth!==effective),{startMonth:effective,monthlyCents:monthly}].sort((a,b)=>a.startMonth.localeCompare(b.startMonth));}
  if(action==='funding'){kind='goalFunding';const i=f.source.indexOf(':');data={goalId:formEl.dataset.goal,type:f.type,sourceKind:f.source.slice(0,i),sourceId:f.source.slice(i+1),date:f.date,amountCents:cents(f.amount),transactionId:f.transactionId,note:f.note};}
  if(action==='plan'){kind='fundingPlan';data={period:formEl.dataset.period,key:formEl.dataset.key,incomeCents:cents(f.income),goalAmounts:{}};for(const g of active(rows,'goal'))data.goalAmounts[g.id]=cents(f['goal_'+g.id]);id=id||'funding_'+data.period+'_'+data.key;}
  if(action==='allocation'){kind='allocationPlan';data={scopeAccount:formEl.dataset.scope,weights:Object.fromEntries(Object.keys(assetNames).map(k=>[k,cents(f[k])]))};id=id||'allocation_'+(data.scopeAccount||'all');}
  await persist([{kind,data,id,version:old?Number(formEl.dataset.version):0}]);close();render();ctx.toast('已保存');
 }catch(err){document.querySelector('#funding-error').textContent=err.message;}finally{buttonEl.disabled=false;}});
 return {editGoal,goalsView,snapshotView,budgetView,assetsPanel,investmentPanel};
}
