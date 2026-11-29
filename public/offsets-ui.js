import {dateRange} from './explore.js';
import {accounting,accountingRows} from './accounting.js';
import {active,base,day,bookOf,bookName,categories} from './domain.js';
import {OFFSET_VERSION,offsetDefaults,offsetFingerprint,createOffsetDecision,createOffsetInbox,reviewBundles,offsetViewRows} from './offsets.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const button=(action,label,attrs='',cls='')=>`<button type="button" data-offset="${action}" class="${cls}" ${attrs}>${label}</button>`;
export function createOffsetsUI(ctx){
 let detailsTab='groups',detailPage=0,reviewState='pending',reviewPage=0,reviewFilter='priority',manual=null;
 let reviewDates='all';
 const selectedReviews=new Map();
 let bulkMode=false, savingChecks=false, editingTag=null, classifyFromReview=false;
 const kinds=['聚餐 / 分摊','代付 / 往返','大额消费冲减'];
 const pageSize=15; 
 const config=()=>active(ctx.getRows(),'offsetConfig').find(x=>x.id==='transfer_offset_config');
 function result(){return accounting(ctx.getRows()).result;}
 function sourceTable(ids,r){return `<div class="table-wrap"><table><thead><tr><th>原始交易</th><th>日期</th><th>账户</th><th class="num">金额</th><th></th></tr></thead><tbody>${ids.map(id=>r.byId.get(id)).filter(Boolean).map(t=>`<tr><td>${esc(t.merchant||t.category)}<span class="subtext">${t.type==='income'?'转入':t.type==='refund'?'退款':'转出'}</span></td><td>${esc(t.date)} ${esc(t.occurredAt?.slice(11,16)||'')}</td><td>${esc(bookName(bookOf(t)))}</td><td class="num">${ctx.fmt(base(t))}</td><td>${t.type==='income'?button('classify','调整归类',`data-id="${esc(t.id)}"`,'link small'):''}</td></tr>`).join('')}</tbody></table></div>`;}
 function scoped(){const r=result();if(!r)return null;const {rows,netMonths}=offsetViewRows(ctx.getRows(),r,ctx.getBook(),ctx.getScope(),ctx.getRange()),range=ctx.getRange();return {r,rows,netMonths:netMonths.filter(x=>x.month>=range.start.slice(0,7)&&x.month<=range.end.slice(0,7)),range};}
 function controls(){const adjusted=ctx.getBasis()==='net';return `<div class="offset-toolbar"><div class="section-tabs" role="group" aria-label="统计口径">${button('net','个人净消费',`aria-pressed="${adjusted}"`)}${button('raw','原始收付',`aria-pressed="${!adjusted}"`)}</div><div class="actions">${button('reviews','冲减审批')}${button('details','冲减细则')}${button('rules','冲减规则')}</div></div>`;}
 async function persist(patch){const old=config(),rows=ctx.getRows(),data={...offsetDefaults,...old,...patch,engineVersion:OFFSET_VERSION,enabled:true,runAt:new Date().toISOString(),sourceFingerprint:offsetFingerprint(rows)};delete data.id;delete data.version;await ctx.persist([{kind:'offsetConfig',id:'transfer_offset_config',version:old?.version||0,data}]);}
 function reviewPanel(){
  const r=result(), book=ctx.getBook();
  const visible=ids=>!book||ids.some(id=>bookOf(r.byId.get(id)||{})===book);
  const monday=dateRange('week',day()).start;
  const start=new Date(monday+'T00:00:00Z');start.setUTCDate(start.getUTCDate()-7);
  const lastMonday=start.toISOString().slice(0,10);
  const inPeriod=ids=>reviewDates==='all'||ids.some(id=>{
   const date=r.byId.get(id)?.date;return date>=lastMonday&&date<monday;
  });
  const all=r.reviews.filter(g=>visible([...g.incomeIds,...g.expenseIds])&&inPeriod([...g.incomeIds,...g.expenseIds]));
  const queue=all.filter(g=>g.state===reviewState).sort((a,b)=>b.date.localeCompare(a.date)||b.priority-a.priority||b.offsetCents-a.offsetCents);
  const waiting=reviewState==='pending'?r.waiting.filter(w=>visible(w.incomeIds)&&inPeriod(w.incomeIds)):[];
  const bundles=reviewBundles(queue,r.byId,reviewState==='pending'?reviewFilter:'all');
  const waitingKeys=new Set(waiting.map(w=>[...w.incomeIds].sort().join('|')));
  const otherBundles=bundles.filter(b=>!waitingKeys.has(b.key));
  const count=otherBundles.length+waiting.length;
  reviewPage=Math.min(reviewPage,Math.max(0,Math.ceil(count/pageSize)-1));
  const labels={pending:'待审批',approved:'已同意',rejected:'已拒绝'};
  const tabs=Object.entries(labels).map(([k,n])=>button('review-tab',n,`data-state="${k}" aria-pressed="${reviewState===k}"`,reviewState===k?'primary':'')).join('');
  const filters=[['priority','优先处理'],['transfer','转账付款'],['meituan','美团'],['purchase','大额购物 / 专款'],['all','全部候选']];
  const filterBar=reviewState==='pending'?`<div class="actions">${filters.map(([id,label])=>button('review-filter',label,`data-filter="${id}" aria-pressed="${reviewFilter===id}"`,reviewFilter===id?'primary small':'small')).join('')}</div>`:'';
  function card(g){
   const attr=`data-group="${esc(g.id)}" data-signature="${esc(g.signature)}"`;
   const actionable=g.state==='pending'&&!g.unavailable;
   const label=bulkMode?'选择':'勾选通过';
   const check=actionable?`<label class="review-check"><input type="checkbox" aria-label="${label} · ${esc(r.byId.get(g.expenseIds[0])?.merchant||g.kind)} · ${ctx.fmt(g.originalCents)}" data-review-check="${esc(g.id)}" data-signature="${esc(g.signature)}" ${selectedReviews.has(g.id)?'checked':''}>${label}</label>`:'';
   const actions=actionable?button('retag','改标签',attr,'link small')+button('reject','不关联',attr,'link small'):g.state!=='pending'||g.invalidApproval?button('undo-review','撤销决定',attr,'link small'):'';
   const line=(id,side)=>{const t=r.byId.get(id);return `<div class="review-line"><span>${side} · ${esc(t.date)}</span><b>${esc(t.merchant||t.category)}</b><strong>${ctx.fmt(base(t))}</strong></div>`;};
   return `<div class="review-item"><div class="review-top">${check}<b>${esc(g.kind)}</b><div class="actions">${actions}</div></div>${g.expenseIds.map(id=>line(id,'付')).join('')}${g.incomeIds.map(id=>line(id,'收')).join('')}<div class="review-total">${g.refundCents?'已退款 '+ctx.fmt(g.refundCents)+' · ':''}抵扣 ${ctx.fmt(g.offsetCents)} · 自付 <b>${ctx.fmt(g.personalCents)}</b></div><details><summary>核对依据与原流水</summary><p>${esc(g.unavailable?'已有其他关联，请核对':g.reason)}</p>${sourceTable([...g.expenseIds,...g.incomeIds],r)}</details></div>`;
  }
  const events=[...waiting.map(w=>({waiting:w})),...otherBundles].slice(reviewPage*pageSize,(reviewPage+1)*pageSize).map(b=>{
   if(b.waiting){const w=b.waiting,choices=queue.filter(g=>JSON.stringify([...g.incomeIds].sort())===JSON.stringify([...w.incomeIds].sort()));return `<section class="offset-event"><h3>已确认分摊用途 · 待关联原单</h3>${sourceTable(w.incomeIds,r)}${choices.map(g=>`<details><summary>候选原单 · ${esc(r.byId.get(g.expenseIds[0])?.merchant)} ${ctx.fmt(g.originalCents)}</summary>${card(g)}</details>`).join('')}${button('link-inbox','选择原支付',`data-id="${esc(w.id)}"`,'small')}</section>`;}
   const [first,...alternatives]=b.choices;
   return `<section class="offset-event">${card(first)}${alternatives.length?`<details><summary>同一收款另有 ${alternatives.length} 个候选原单</summary>${alternatives.map(g=>`<div class="offset-event">${card(g)}</div>`).join('')}</details>`:''}</section>`;
  }).join('');
  const bulkTools=reviewState==='pending'?`<div class="actions review-bulk">${button('bulk-toggle',bulkMode?'退出多选':'多选')}${bulkMode?button('bulk-approve','通过所选（'+selectedReviews.size+'）',selectedReviews.size?'':'disabled','primary'):''}</div>`:'';
  const dateTabs=[['last','上周'],['all','全部日期']].map(([id,label])=>button('review-dates',label,`data-dates="${id}" aria-pressed="${reviewDates===id}"`,reviewDates===id?'primary small':'small')).join('');
  ctx.modal('冲减审批',`<div class="offset-detail-tabs actions">${tabs}${button('link-manual','手动关联')}</div><div class="actions">${dateTabs}</div>${filterBar}${bulkTools}<div class="offset-count">${esc(book?bookName(book):'全部账本')} · ${reviewDates==='all'?'全部日期':'上周'} · ${count} 组</div>${events||'<div class="empty-chart">当前条件下暂无记录</div>'}<div class="actions">${reviewPage?button('review-prev','上一页'):''}${(reviewPage+1)*pageSize<count?button('review-next','下一页'):''}</div>`,true);
 }
 function updateBulkCount(){
  const b=document.querySelector('[data-offset="bulk-approve"]');
  if(b){b.textContent='通过所选（'+selectedReviews.size+'）';b.disabled=!selectedReviews.size;}
 }
 async function approveChecks(selections){
  if(savingChecks)return;
  savingChecks=true;
  const panel=document.querySelector('#dialog'),scroll=panel.scrollTop;
  panel.inert=true;
  try{
   const rows=ctx.getRows(),r=result(),claimed=new Set(),ops=[];
   for(const [id,signature] of selections){
    const g=r.reviews.find(item=>item.id===id);
    if(!g||g.state!=='pending'||g.unavailable||g.signature!==signature)throw Error('候选已变化，请重新核对');
    for(const source of [...g.expenseIds,...g.incomeIds]){
     if(claimed.has(source))throw Error('同一笔流水只能选一个关联，请取消重复选择');
     claimed.add(source);
    }
    ops.push(await createOffsetDecision(rows,g.expenseIds,g.incomeIds,g.kind,'approved',r));
   }
   if(!ops.length)return;
   await ctx.persist(ops);
   selectedReviews.clear();ctx.render();reviewPanel();panel.scrollTop=scroll;ctx.toast('已通过 '+ops.length+' 项');
  }finally{panel.inert=false;savingChecks=false;}
 }
 document.addEventListener('change',async e=>{
  const box=e.target;if(!box.matches('[data-review-check]'))return;
  if(bulkMode){
   if(box.checked){
    const r=result(),g=r.reviews.find(item=>item.id===box.dataset.reviewCheck);
    const used=new Set(r.reviews.filter(item=>selectedReviews.has(item.id)).flatMap(item=>[...item.expenseIds,...item.incomeIds]));
    if(!g||[...g.expenseIds,...g.incomeIds].some(id=>used.has(id))){box.checked=false;ctx.toast('这笔流水已经选了另一个关联');return;}
    selectedReviews.set(g.id,box.dataset.signature);
   }else selectedReviews.delete(box.dataset.reviewCheck);
   updateBulkCount();return;
  }
  try{await approveChecks([[box.dataset.reviewCheck,box.dataset.signature]]);}catch(err){box.checked=false;ctx.toast(err.message);}
 });
 function editTags(id){
  const r=result(),g=r.reviews.find(item=>item.id===id);
  if(!g||g.state!=='pending')return reviewPanel();
  editingTag={id,signature:g.signature,version:g.decisionVersion,configVersion:config()?.version||0};
  const options=(items,value)=>items.map(x=>`<option ${x===value?'selected':''}>${esc(x)}</option>`).join('');
  ctx.modal('改标签',`<form data-offset-form="tags"><label>冲减标签<select name="kind">${options(kinds,g.kind)}</select></label>${g.expenseIds.map(id=>{const t=r.byId.get(id);return `<label>${esc(t.merchant||'原支付')} · 支出分类<select data-expense-tag="${esc(id)}">${options([...new Set([t.category,...categories,...r.tx.filter(t=>t.type==='expense').map(t=>t.category)].filter(Boolean))],t.category)}</select></label>`;}).join('')}${g.incomeIds.map(id=>`<div class="list-line"><span>${esc(r.byId.get(id).merchant||'收款')}</span>${button('classify','改收款标签',`data-id="${esc(id)}" data-review-origin="1"`,'link small')}</div>`).join('')}<div class="form-actions">${button('back-review','返回')}<button type="submit" class="primary">保存标签</button></div></form>`);
 }
 function manualEditor(incomeIds=[],kind='聚餐 / 分摊'){
  manual={incomeIds:new Set(incomeIds),expenseIds:new Set(),kind,fromInbox:incomeIds.length>0};
  ctx.modal('手动关联冲减',`<form data-offset-form="link"><label>匹配类型<select name="kind">${['聚餐 / 分摊','代付 / 往返','大额消费冲减'].map(x=>`<option ${x===kind?'selected':''}>${x}</option>`).join('')}</select></label><label>查找流水<input name="search" type="search" placeholder="商户、日期、金额"></label><div data-offset-results></div><div class="form-actions">${button('reviews','返回审批')}<button class="primary" type="submit">保存为待审批</button></div></form>`,true);
  drawChoices();
 }
 function drawChoices(){
  const el=document.querySelector('[data-offset-results]');if(!el||!manual)return;
  const q=el.closest('form').elements.search.value.trim().toLowerCase(),r=result();
  const selectable=r.tx.filter(t=>['income','expense'].includes(t.type)&&(!manual.fromInbox||t.type==='expense'||manual.incomeIds.has(t.id)));
  const refDate=manual.fromInbox?r.byId.get([...manual.incomeIds][0]).date:'';
  const target=[...manual.incomeIds].reduce((n,id)=>n+base(r.byId.get(id)),0);
  const selected=selectable.filter(t=>manual.incomeIds.has(t.id)||manual.expenseIds.has(t.id));
  const options=selectable.filter(t=>!manual.incomeIds.has(t.id)&&!manual.expenseIds.has(t.id)&&`${t.date} ${t.merchant} ${base(t)/100}`.toLowerCase().includes(q)).reverse();
  if(refDate)options.sort((a,b)=>{
   const score=t=>Math.abs(Date.parse(t.date)-Date.parse(refDate))/86400000+(base(t)<target?14:0);
   return score(a)-score(b);
  });
  const choice=(t,checked)=>`<label class="list-line"><input type="checkbox" data-offset-choice="${esc(t.id)}" ${checked?'checked':''} ${manual.fromInbox&&t.type==='income'?'disabled':''}>${esc(t.date)} · ${esc(t.merchant||t.category)} · ${t.type==='expense'?'出':'入'} ${ctx.fmt(base(t))}</label>`;
  el.innerHTML=selected.map(t=>choice(t,true)).join('')+options.slice(0,24).map(t=>choice(t,false)).join('');
 }
 document.addEventListener('input',e=>{if(e.target.closest('[data-offset-form="link"]')&&e.target.name==='search')drawChoices();});
 document.addEventListener('change',e=>{const id=e.target.dataset.offsetChoice;if(!id||!manual)return;const t=result().byId.get(id),selected=t.type==='income'?manual.incomeIds:manual.expenseIds;if(e.target.checked)selected.add(id);else selected.delete(id);drawChoices();});
 function details(tab=detailsTab){detailsTab=tab;const s=scoped();if(!s)return;const {r,range}=s;
  const inScope=id=>{const t=r.byId.get(id);return t&&t.date>=range.start&&t.date<=range.end&&(!ctx.getBook()||bookOf(t)===ctx.getBook());};
  const gs=r.groups.filter(g=>g.expenseIds.some(inScope));
  const tabs=[['groups','AA / 代付'],['allowances','生活费归月'],['net','转账净额'],['review','需核对的归类']];
  let content='';
  if(tab==='groups'){const start=detailPage*20;content=`<div class="offset-count">${gs.length} 组 · 已抵扣 ${ctx.fmt(gs.reduce((n,g)=>n+g.offsetCents,0))}</div>${gs.slice(start,start+20).map(g=>`<details class="offset-event"><summary><b>${esc(g.kind)}</b><span>${r.byId.get(g.expenseIds[0])?.date||''} · ${esc(r.byId.get(g.expenseIds[0])?.merchant)}</span><span>抵扣 ${ctx.fmt(g.offsetCents)} · 自付 ${ctx.fmt(g.personalCents)}</span><span class="badge">${g.status}</span></summary><div class="offset-facts"><span>原支付 ${ctx.fmt(g.originalCents)}</span><span>退款 ${ctx.fmt(g.refundCents)}</span><span>转入抵扣 ${ctx.fmt(g.offsetCents)}</span><span>最终承担 ${ctx.fmt(g.personalCents)}</span></div>${sourceTable([...g.expenseIds,...g.incomeIds],r)}${button('undo-review','撤销决定',`data-group="${esc(g.id)}"`,'link small')}</details>`).join('')||'<div class="empty-chart">当前范围暂无已匹配消费</div>'}<div class="actions">${detailPage?button('prev','上一页'):''}${start+20<gs.length?button('next','下一页'):''}</div>`;}
  if(tab==='allowances')content=`<div class="table-wrap"><table><thead><tr><th>归属月份</th><th>实际到账</th><th>来源</th><th class="num">金额</th><th>状态</th><th></th></tr></thead><tbody>${r.allowances.filter(a=>a.month>=range.start.slice(0,7)&&a.month<=range.end.slice(0,7)&&(!ctx.getBook()||bookOf(r.byId.get(a.id))===ctx.getBook())).map(a=>`<tr><td>${a.month}</td><td>${a.date}</td><td>${esc(a.merchant)}</td><td class="num">${ctx.fmt(a.amountCents)}</td><td>${a.duplicate?'同月多笔 · 待核对':a.manual?'已调整':'自动归月'}</td><td>${button('classify','调整',`data-id="${esc(a.id)}"`,'link small')}</td></tr>`).join('')}</tbody></table></div>`;
  if(tab==='net')content=s.netMonths.map(m=>`<details class="offset-event"><summary><b>${m.month}</b><span>转出 ${ctx.fmt(m.expenseCents)} − 转入 ${ctx.fmt(m.incomeCents)}</span><span>${m.expenseCents>=m.incomeCents?'净转出':'净转入'} ${ctx.fmt(Math.abs(m.expenseCents-m.incomeCents))}</span></summary>${sourceTable(m.ids,r)}</details>`).join('');
  if(tab==='review')content=button('reviews','打开冲减审批')+r.issues.filter(i=>i.ids.some(inScope)).map(i=>`<details class="offset-event"><summary>${esc(i.type)}</summary>${sourceTable(i.ids,r)}</details>`).join('');
  ctx.modal('冲减细则',`<div class="offset-detail-tabs actions">${tabs.map(([k,n])=>button('tab',n,`data-tab="${k}"`,tab===k?'primary':'')).join('')}</div>${content}`);
 }
 function classify(id){const r=result(),t=r?.byId.get(id);if(!t)return;const c=config()?.classifications?.[id],a=r.allowances.find(a=>a.id===id);ctx.modal('调整转入归类',`<form data-offset-form="classify" data-id="${esc(id)}"><strong>${esc(t.merchant)} · ${ctx.fmt(base(t))}</strong><div class="form-grid"><label>归类<select name="kind">${[['allowance','生活费'],['bonus','bonus'],['transfer','普通转入'],['awaiting','分摊返款 · 待关联原单']].map(([v,n])=>`<option value="${v}" ${(c?.kind||(a?'allowance':t.category==='bonus'?'bonus':'transfer'))===v?'selected':''}>${n}</option>`).join('')}</select></label><label>生活费所属月份<input name="month" type="month" value="${c?.month||a?.month||t.date.slice(0,7)}" min="1900-01" required></label></div><div class="form-actions">${button('cancel','取消')}<button type="submit" class="primary">保存并重算</button></div></form>`);}
 document.addEventListener('click',async e=>{const b=e.target.closest('[data-offset]');if(!b)return;try{
  const action=b.dataset.offset;if(action==='run'){ctx.setBasis('net');ctx.render();ctx.toast('已完成转账冲减');return;}
  if(action==='net'||action==='raw'){ctx.setBasis(action);ctx.render();return;}
  if(action==='details'||action==='tab'){detailPage=0;return details(b.dataset.tab||'groups');}
  if(action==='prev'||action==='next'){detailPage+=action==='prev'?-1:1;return details();}
  if(action==='net-detail'){const s=scoped(),m=s.netMonths.find(m=>m.month===b.dataset.month);return ctx.modal(m.month+' · 转账净额',sourceTable(m.ids,s.r));}
  if(action==='refunds'){const s=scoped();return ctx.modal('未关联退款',sourceTable(s.r.projected.filter(x=>x.data.type==='refund'&&x.data.date>=s.range.start&&x.data.date<=s.range.end&&(!ctx.getBook()||bookOf(x.data)===ctx.getBook())).map(x=>x.id),s.r));}
  if(action==='classify'){classifyFromReview=!!b.dataset.reviewOrigin||!!b.closest('.review-item');return classify(b.dataset.id);}
  if(action==='cancel'){if(classifyFromReview){classifyFromReview=false;return reviewPanel();}return ctx.close();}
  if(action==='back-review')return reviewPanel();
  if(action==='retag')return editTags(b.dataset.group);
  if(action==='bulk-toggle'){selectedReviews.clear();bulkMode=!bulkMode;return reviewPanel();}
  if(action==='bulk-approve'){await approveChecks([...selectedReviews]);return;}
  if(action==='review-dates'){reviewDates=b.dataset.dates;reviewPage=0;selectedReviews.clear();return reviewPanel();}
  if(action==='reviews')reviewDates=b.dataset.reviewWeek||'all';
  if(action==='reviews'||action==='review-tab'){classifyFromReview=false;selectedReviews.clear();bulkMode=false;reviewState=b.dataset.state||'pending';reviewPage=0;return reviewPanel();}
  if(action==='review-filter'){selectedReviews.clear();reviewFilter=b.dataset.filter;reviewPage=0;return reviewPanel();}
  if(action==='review-next'||action==='review-prev'){reviewPage+=action==='review-next'?1:-1;return reviewPanel();}
  if(action==='link-manual')return manualEditor();
  if(action==='link-inbox'){const w=result().waiting.find(w=>w.id===b.dataset.id);if(w)return manualEditor(w.incomeIds,w.kind);}
  if(['approve','reject','undo-review'].includes(action)){
   const r=result(),g=r.reviews.find(g=>g.id===b.dataset.group);if(!g||b.dataset.signature&&b.dataset.signature!==g.signature){reviewPanel();throw Error('流水已变更，请重新核对');}
   b.disabled=true;const state=action==='approve'?'approved':action==='reject'?'rejected':'pending';
   await ctx.persist([await createOffsetDecision(ctx.getRows(),g.expenseIds,g.incomeIds,g.kind,state,r)]);
   selectedReviews.delete(g.id);ctx.render();reviewPanel();ctx.toast(state==='approved'?'已同意冲减':state==='rejected'?'已拒绝关联':'已撤销决定');return;
  }
  if(action==='rules'){const c={...offsetDefaults,...config()};return ctx.modal('生活费规则',`<form data-offset-form="rules"><div class="form-grid"><label>生活费金额下限（元）<input name="min" type="number" min="0" step="0.01" value="${c.allowanceMinCents/100}" required></label><label>生活费金额上限（元）<input name="max" type="number" min="0" step="0.01" value="${c.allowanceMaxCents/100}" required></label><label>月底提前发放天数<input name="endDays" type="number" min="0" max="10" value="${c.monthEndDays}" required></label></div><div class="form-actions">${button('cancel','取消')}<button type="submit" class="primary">保存并重算</button></div></form>`);}
 }catch(err){ctx.toast(err.message);}finally{b.disabled=false;}});
 document.addEventListener('submit',async e=>{const form=e.target;if(!form.dataset.offsetForm)return;e.preventDefault();const b=form.querySelector('[type=submit]');b.disabled=true;try{const f=Object.fromEntries(new FormData(form));if(form.dataset.offsetForm==='tags'){
  const rows=ctx.getRows(),r=result(),g=r.reviews.find(item=>item.id===editingTag?.id),cfg=config();
  if(!g||g.state!=='pending'||g.signature!==editingTag.signature||g.decisionVersion!==editingTag.version)throw Error('流水已变化，请返回重新核对');
  const changes=[],overrides={...cfg?.transactionOverrides};let configChanged=false;
  for(const field of form.querySelectorAll('[data-expense-tag]')){
   const id=field.dataset.expenseTag,t=r.byId.get(id);if(t.category===field.value)continue;
   const raw=rows.find(row=>row.id===id&&!row.deleted);
   const data={...raw.data,category:field.value};
   if(['转账','待分类'].includes(field.value)){data.reviewStatus='pending';delete data.fundNature;}
   else{data.reviewStatus='confirmed';data.fundNature='consumption';}
   changes.push({id,kind:'transaction',version:raw.version,data});
   if(overrides[id]?.category){overrides[id]={...overrides[id]};delete overrides[id].category;if(!Object.keys(overrides[id]).length)delete overrides[id];configChanged=true;}
  }
  if(configChanged){if(cfg.version!==editingTag.configVersion)throw Error('分类已变化，请重新核对');const {id,version,...data}=cfg;changes.push({id,version,kind:'offsetConfig',data:{...data,transactionOverrides:overrides}});}
  if(changes.length||f.kind!==g.kind){
   const replaced=new Map(changes.map(c=>[c.id,{...c,version:c.version+1}]));
   const updated=rows.map(row=>replaced.get(row.id)||row);
   changes.push(await createOffsetDecision(updated,g.expenseIds,g.incomeIds,f.kind,'pending'));
   await ctx.persist(changes);selectedReviews.delete(g.id);ctx.render();
  }
  reviewPanel();ctx.toast('已保存标签');return;
 }if(form.dataset.offsetForm==='link'){
  const op=await createOffsetDecision(ctx.getRows(),[...manual.expenseIds],[...manual.incomeIds],f.kind,'pending',result());
  if(!manual.expenseIds.size||!manual.incomeIds.size)throw Error('请选择至少一笔支出和一笔转入');
  if(op.version)throw Error('该关联已在审批列表中');
  await ctx.persist([op]);manual=null;ctx.render();reviewState='pending';reviewPage=0;reviewPanel();return;
 }if(form.dataset.offsetForm==='classify'&&f.kind==='awaiting'){
  await ctx.persist([await createOffsetInbox(ctx.getRows(),[form.dataset.id])]);ctx.render();reviewState='pending';reviewPage=0;reviewPanel();return;
 }if(form.dataset.offsetForm==='classify')await persist({classifications:{...config()?.classifications,[form.dataset.id]:{kind:f.kind,...(f.kind==='allowance'?{month:f.month}:{})}}});else await persist({allowanceMinCents:Math.round(Number(f.min)*100),allowanceMaxCents:Math.round(Number(f.max)*100),monthEndDays:Number(f.endDays)});if(classifyFromReview){classifyFromReview=false;selectedReviews.clear();ctx.render();reviewPanel();}else{ctx.close();ctx.render();}}catch(err){ctx.toast(err.message);}finally{b.disabled=false;}});
 return {controls,result,viewRows:()=>ctx.getBasis()==='net'?accountingRows(ctx.getRows(),'net',ctx.getScope()):null,sourceModal:(ids,title)=>{const r=result(),all=new Set(ids);for(const g of r.groups)if(g.expenseIds.some(id=>all.has(id)))for(const id of [...g.expenseIds,...g.incomeIds])all.add(id);ctx.modal(title,sourceTable([...all],r));}};
}
