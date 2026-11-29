import {active,base,bookOf,validDate} from './domain.js';
export const OFFSET_VERSION=1;
export const offsetDefaults={allowanceMinCents:0,allowanceMaxCents:0,monthEndDays:0};
const father=t=>/(?!)/.test(t.merchant||'');
const parent=t=>father(t)||/(?!)/.test(t.merchant||'');
const when=t=>Date.parse(t.occurredAt||t.date+'T12:00:00+08:00');
const days=(a,b)=>(when(a)-when(b))/86400000;
const peer=t=>/转账|收款|红包|代买|代付/.test(t.merchant||'')||t.category==='转账';
const person=t=>(t.merchant||'').replace(/^(群收款|微信红包|二维码收款|转账|收款)[-—·]?(来自|转给)?/,'').replace(/[\s⋯…]/g,'');
const explicitBonus=t=>t.fundNature==='gift'&&t.reviewStatus==='confirmed'||/用户确认[：:].*(生日|bonus|赠)/i.test(t.note||'');
const key=(es,is)=>'g_'+[...es.map(t=>t.id),...is.map(t=>t.id)].sort().join('|');
export function allowanceMonth(t,monthEndDays=0){
 const [y,m,d]=t.date.split('-').map(Number),end=new Date(Date.UTC(y,m,0)).getUTCDate();
 return d>end-monthEndDays?new Date(Date.UTC(y,m,1)).toISOString().slice(0,7):t.date.slice(0,7);
}
export function offsetFingerprint(rows){
 const tx=active(rows,'transaction').sort((a,b)=>a.id.localeCompare(b.id));
 let a=2166136261,b=5381;const s=JSON.stringify(tx);
 for(let i=0;i<s.length;i++){a=Math.imul(a^s.charCodeAt(i),16777619);b=Math.imul(b,33)^s.charCodeAt(i);}
 return tx.length+'-'+(a>>>0).toString(16)+'-'+(b>>>0).toString(16);
}
const reviewStates = ['pending', 'approved', 'rejected'];
function validateDecision(d) {
 const lists = [d?.expenseIds, d?.incomeIds];
 if (!reviewStates.includes(d?.state) || !['聚餐 / 分摊','代付 / 往返','大额消费冲减'].includes(d.kind) ||
     !lists.every(list => Array.isArray(list) && list.length >= 1 && list.length <= 16 && list.every(id => typeof id === 'string' && /^[-a-zA-Z0-9_:]{1,160}$/.test(id))) ||
     new Set(lists.flat()).size !== lists.flat().length || !/^[0-9a-f]{8}-[0-9a-f]{8}$/.test(d.signature || '') ||
     !Number.isFinite(Date.parse(d.updatedAt))) throw Error('冲减审批记录无效');
}
function evidenceSignature(es, incomes, refunds) {
 const source = [...es, ...incomes].sort((a,b) => a.id.localeCompare(b.id)).map(t =>
  [t.id, t.type, base(t), when(t), bookOf(t), t.accountId, t.merchant, t.category, t.fundNature, t.reviewStatus, refunds.get(t.id) || 0]);
 let a=2166136261, b=5381;
 for (const ch of JSON.stringify(source)) { a=Math.imul(a ^ ch.charCodeAt(0), 16777619); b=Math.imul(b,33) ^ ch.charCodeAt(0); }
 return [a,b].map(n => (n>>>0).toString(16).padStart(8,'0')).join('-');
}
export function validateOffsetConfig(v){
 if(v.reviewInbox){const {incomeIds,kind}=v.reviewInbox;if(v.engineVersion!==OFFSET_VERSION||!Array.isArray(incomeIds)||!incomeIds.length||incomeIds.length>16||new Set(incomeIds).size!==incomeIds.length||incomeIds.some(id=>typeof id!=='string'||!/^[-a-zA-Z0-9_:]{1,160}$/.test(id))||!['聚餐 / 分摊','代付 / 往返','大额消费冲减'].includes(kind))throw Error('待关联收款无效');return;}
 if(v.reviewDecision){if(v.engineVersion!==OFFSET_VERSION)throw Error('审批版本无效');validateDecision(v.reviewDecision);return;}
 if(v.engineVersion!==OFFSET_VERSION||typeof v.enabled!=='boolean'||typeof v.sourceFingerprint!=='string'||v.sourceFingerprint.length>100||typeof v.runAt!=='string'||!Number.isFinite(Date.parse(v.runAt)))throw Error('冲减执行记录无效');
 const o={...offsetDefaults,...v};
 if(!Number.isSafeInteger(o.allowanceMinCents)||!Number.isSafeInteger(o.allowanceMaxCents)||o.allowanceMinCents<0||o.allowanceMinCents>o.allowanceMaxCents||!Number.isInteger(o.monthEndDays)||o.monthEndDays<0||o.monthEndDays>10)throw Error('生活费规则无效');
 if(v.ignoredGroups&&(!Array.isArray(v.ignoredGroups)||v.ignoredGroups.some(x=>typeof x!=='string'||x.length>4000)))throw Error('冲减排除记录无效');
 for(const [id,c] of Object.entries(v.classifications||{}))if(!id||!c||!['bonus','transfer','allowance'].includes(c.kind)||(c.month&&!validDate(c.month+'-01')))throw Error('转入归类无效');
 for(const m of v.manualMatches||[])if(!Array.isArray(m.incomeIds)||!m.incomeIds.length||!Array.isArray(m.expenseIds)||!m.expenseIds.length||[...m.incomeIds,...m.expenseIds].some(x=>typeof x!=='string'))throw Error('手动冲减关联无效');
 for(const [id,o] of Object.entries(v.transactionOverrides||{}))if(!id||!o||(o.exclude!==undefined&&typeof o.exclude!=='boolean')||(o.category!==undefined&&(typeof o.category!=='string'||o.category.length>100)))throw Error('已确认用途无效');
}

export function computeOffsets(rows,options={}){
 const opts={...offsetDefaults,...options},tx=active(rows,'transaction').map(t=>({...t,...(opts.transactionOverrides?.[t.id]?.category?{category:opts.transactionOverrides[t.id].category,reviewStatus:'confirmed',fundNature:'consumption'}:{})})).sort((a,b)=>when(a)-when(b)||a.id.localeCompare(b.id)),byId=new Map(tx.map(t=>[t.id,t]));
 const expenses=tx.filter(t=>t.type==='expense'&&!opts.transactionOverrides?.[t.id]?.exclude),incomes=tx.filter(t=>t.type==='income'&&!opts.transactionOverrides?.[t.id]?.exclude),remaining=new Map(tx.map(t=>[t.id,opts.transactionOverrides?.[t.id]?.exclude?0:base(t)]));
 const consumedRefunds=new Set(),refundTotals=new Map(),protectedIds=new Set(),allowances=[],issues=[],groups=[],ignored=new Set(opts.ignoredGroups||[]),classes=opts.classifications||{};
 for(const t of tx.filter(t=>t.type==='refund')){
  const original=byId.get(t.refundOf);if(!original||original.type!=='expense')continue;
  const n=Math.min(remaining.get(original.id),base(t));remaining.set(original.id,remaining.get(original.id)-n);refundTotals.set(original.id,(refundTotals.get(original.id)||0)+n);
  remaining.set(t.id,base(t)-n);if(n===base(t))consumedRefunds.add(t.id);
 }
 for(const t of incomes){
  const override=classes[t.id],v=base(t),isAllowance=override?.kind==='allowance'||!override&&(t.category==='生活费'||t.fundNature==='living_allowance'||father(t)&&v>=opts.allowanceMinCents&&v<=opts.allowanceMaxCents&&!explicitBonus(t));
  if(isAllowance){const month=override?.month||allowanceMonth(t,opts.monthEndDays);allowances.push({id:t.id,month,date:t.date,amountCents:v,merchant:t.merchant,manual:!!override,duplicate:false});protectedIds.add(t.id);continue;}
  if(override?.kind==='transfer')continue;
  if(override?.kind==='bonus'||explicitBonus(t)||parent(t)||['工资','兼职','利息','奖金'].includes(t.category)||['earned_income','earmarked_support'].includes(t.fundNature)||!peer(t))protectedIds.add(t.id);
 }
 for(const a of allowances){a.duplicate=allowances.filter(b=>b.month===a.month).length>1;if(a.duplicate)issues.push({type:'生活费重复候选',ids:[a.id],month:a.month});}
 const inboxes=active(rows,'offsetConfig').map(r=>({...r.reviewInbox,id:r.id,version:r.version})).filter(w=>w.incomeIds);
 const candidates=new Map(), reviews=[], heldTransfers=[], usedIncomes=new Set(), usedExpenses=new Set();
 const available=t=>remaining.get(t.id)||0;
 const decisions=new Map();
 for(const record of active(rows,'offsetConfig')){
  const d=record.reviewDecision;
  if(!d)continue;
  const candidateKey='g_'+[...d.expenseIds,...d.incomeIds].sort().join('|');
  decisions.set(candidateKey,{...d,recordId:record.id,version:record.version});
 }
 function propose(es,is,kind,reason,priority=0,legacy=false){
  if(!es.length||!is.length||es.some(t=>!t||t.type!=='expense')||is.some(t=>!t||t.type!=='income'))return;
  const id=key(es,is), previous=candidates.get(id);
  if(!legacy&&!decisions.has(id)&&inboxes.some(w=>w.incomeIds.some(id=>is.some(t=>t.id===id)) && (is.length!==w.incomeIds.length||!w.incomeIds.every(id=>is.some(t=>t.id===id)))))return;
  if(previous){if(priority>previous.priority)Object.assign(previous,{priority,kind,reason});return previous;}
  const original=es.reduce((n,e)=>n+base(e),0), refund=es.reduce((n,e)=>n+(refundTotals.get(e.id)||0),0), credit=is.reduce((n,t)=>n+base(t),0);
  const g={id,kind,reason,priority,legacy,expenseIds:es.map(t=>t.id),incomeIds:is.map(t=>t.id),originalCents:original,refundCents:refund,offsetCents:credit,personalCents:original-refund-credit,
   date:is.map(t=>t.date).sort().at(-1), signature:evidenceSignature(es,is,refundTotals)};
  candidates.set(id,g);return g;
 }
 const allowanceIds=new Set(allowances.map(a=>a.id));
 const blockedIncome=t=>allowanceIds.has(t.id)||['allowance','bonus','transfer'].includes(classes[t.id]?.kind)||explicitBonus(t)||opts.transactionOverrides?.[t.id]?.exclude;
 for(const m of opts.manualMatches||[]){
  const g=propose(m.expenseIds.map(id=>byId.get(id)),m.incomeIds.map(id=>byId.get(id)),m.kind||'大额消费冲减','此前手动确认',5,true);
  if(!g)issues.push({type:'手动关联需重新核对',ids:[...m.expenseIds,...m.incomeIds]});
 }
 for(const d of decisions.values()){
  const g=propose(d.expenseIds.map(id=>byId.get(id)),d.incomeIds.map(id=>byId.get(id)),d.kind,'已保存审批',4);
  if(!g)issues.push({type:'审批原流水已变更或删除',ids:[...d.expenseIds,...d.incomeIds]});
 }
 const food=t=>t.category==='餐饮'||/美团|饭店|火锅/.test(t.merchant||'');
 const priorityExpense=t=>t.category==='转账'||/美团/.test(t.merchant||'')||t.category==='购物'&&base(t)>=50000;
 const market=expenses.filter(t=>available(t)>0), credits=incomes.filter(t=>available(t)>0&&!blockedIncome(t));
 const ordinary=credits.filter(t=>!protectedIds.has(t.id));
 // Calendar buckets bound searches even for multi-year ledgers. Use exact timestamps for eligibility.
 const windows=new Map();
 for(const e of market){const dayNumber=Math.floor(when(e)/86400000);if(!windows.has(dayNumber))windows.set(dayNumber,[]);windows.get(dayNumber).push(e);}
 const equalCredits=new Map();
 for(const i of ordinary){const n=base(i);if(!equalCredits.has(n))equalCredits.set(n,[]);equalCredits.get(n).push(i);}
 for(const i of credits){
  const n=available(i),dayNumber=Math.floor(when(i)/86400000),ordinaryCredit=!protectedIds.has(i.id);
  if(!ordinaryCredit&&!(parent(i)||i.fundNature==='earmarked_support'))continue;
  const nearby=[];
  for(let d=dayNumber-14;d<=dayNumber+3;d++)nearby.push(...(windows.get(d)||[]));
  const weaker=[];
  for(const e of nearby){
   const cost=available(e),lag=days(i,e),gap=Math.abs(lag);if(cost<n)continue;
   if(cost===n&&(ordinaryCredit&&(gap<=30/1440||person(i).length>1&&person(i)===person(e)&&gap<=7)||n>=100000&&gap<=7)){
    propose([e],[i],n>=100000?'大额消费冲减':'代付 / 往返','等额收付款，需核对两笔用途',priorityExpense(e)?3:2);
   }
   if(ordinaryCredit&&n>=1000&&Math.abs(cost-2*n)<=2&&lag>=0&&lag<=7&&(food(e)||priorityExpense(e))){
    propose([e],[i],'聚餐 / 分摊','转入约为原单的一半',priorityExpense(e)?3:2);
   }
   if(ordinaryCredit&&lag>=-.1&&lag<=14){
    const people=Math.round(cost/n);
    if(people>=3&&people<=10&&Math.abs(cost-people*n)<=people){
     const members=(equalCredits.get(n)||[]).filter(j=>days(j,e)>=-.1&&days(j,e)<=14);
     if(members.length===people-1&&new Set(members.map(person)).size===members.length)propose([e],members,'聚餐 / 分摊','多人等额返款，含延迟付款',priorityExpense(e)?3:2);
    }
   }
   // Different amounts are hypotheses, never automatic write-offs. Limit broad near-time alternatives.
   if(n<cost&&n>=1000&&gap<=3&&n>=cost*.25&&((ordinaryCredit&&(priorityExpense(e)||food(e)))||n>=100000&&(parent(i)||i.fundNature==='earmarked_support'))){
    weaker.push({e,rank:(priorityExpense(e)?2:0)+(n>=100000?2:0)+n/cost-gap/4});
   }
  }
  for(const {e} of weaker.sort((a,b)=>b.rank-a.rank||a.e.id.localeCompare(b.e.id)).slice(0,3))
   propose([e],[i],n>=100000?'大额消费冲减':'代付 / 往返','附近有金额不同的收付款，需确认是否补付或分摊',1);
 }
 const sorted=[...candidates.values()].sort((a,b)=>{
  const da=decisions.get(a.id),db=decisions.get(b.id);
  const seq=g=>g.legacy?0:decisions.get(g.id)?.state==='approved'?1:2;
  return seq(a)-seq(b)||(da?.updatedAt||'').localeCompare(db?.updatedAt||'')||a.id.localeCompare(b.id);
 });
 for(const g of sorted){
  const d=decisions.get(g.id),stale=d&&d.signature!==g.signature;
  if(d)g.kind=d.kind;
  g.state=stale?'pending':d?.state||(ignored.has(g.id)?'rejected':g.legacy?'approved':'pending');
  g.stale=!!stale;g.decisionRecordId=d?.recordId;g.decisionVersion=d?.version||0;
  const blocked=g.incomeIds.some(id=>blockedIncome(byId.get(id)))||g.expenseIds.some(id=>opts.transactionOverrides?.[id]?.exclude);
  const conflict=g.incomeIds.some(id=>usedIncomes.has(id))||g.expenseIds.some(id=>usedExpenses.has(id));
  if(g.personalCents<0||blocked||conflict){
   if(g.state==='approved')issues.push({type:'已有冲减审批需要重新核对',ids:[...g.expenseIds,...g.incomeIds]});
   if(d||g.legacy){g.unavailable=true;g.invalidApproval=g.state==='approved';if(g.invalidApproval)g.state='pending';reviews.push(g);}continue;
  }
  if(g.state==='approved'){
   const total=g.originalCents-g.refundCents,shares=g.expenseIds.map(id=>Math.floor(g.offsetCents*remaining.get(id)/total));
   shares[shares.length-1]+=g.offsetCents-shares.reduce((s,n)=>s+n,0);
   g.expenseIds.forEach((id,index)=>{remaining.set(id,remaining.get(id)-shares[index]);usedExpenses.add(id);});
   g.incomeIds.forEach(id=>{remaining.set(id,0);usedIncomes.add(id);});
   groups.push({...g,status:'已确认',allocations:g.expenseIds.map((id,index)=>({id,cents:shares[index]}))});
  }
  reviews.push(g);
 }
 const heldIds=new Set();
 for(const g of reviews.filter(g=>!g.unavailable&&g.state!=='approved')){
  for(const id of g.incomeIds){const t=byId.get(id);if(g.state==='pending'||!protectedIds.has(id))heldIds.add(id);}
  for(const id of g.expenseIds){const t=byId.get(id);if(t.category==='转账'&&t.reviewStatus!=='confirmed')heldIds.add(id);}
 }
 const waiting=[];
 for(const inbox of inboxes){
  const ids=inbox.incomeIds.filter(id=>{const t=byId.get(id);return t?.type==='income'&&available(t)>0&&!blockedIncome(t);});
  if(!ids.length)continue;
  ids.forEach(id=>heldIds.add(id));waiting.push({...inbox,incomeIds:ids});
 }
 const partialCandidates=reviews.filter(g=>!g.unavailable&&g.state==='pending'&&g.kind==='大额消费冲减'&&g.personalCents>0).map(g=>({incomeId:g.incomeIds[0],expenseId:g.expenseIds[0],amountCents:g.offsetCents}));
 const allowanceMap=new Map(allowances.map(a=>[a.id,a]));
 const ordinaryIn=t=>!protectedIds.has(t.id)&&available(t)>0&&(classes[t.id]?.kind==='transfer'||t.category!=='bonus'||base(t)>=100000);
 const ordinaryOut=t=>!usedExpenses.has(t.id)&&t.category==='转账'&&t.fundNature!=='consumption'&&t.reviewStatus!=='confirmed';
 const projected=[],netSources=[];
 for(const t of tx){
  const n=available(t);if(consumedRefunds.has(t.id)||!n)continue;
  if(heldIds.has(t.id)&&!usedExpenses.has(t.id)){heldTransfers.push({...t,remainingCents:n});continue;}
  if(t.type==='income'&&ordinaryIn(t)||t.type==='expense'&&ordinaryOut(t)){netSources.push({...t,remainingCents:n});continue;}
  const a=allowanceMap.get(t.id),data={...t,amountCents:n,currency:'CNY',fx:1};
  if(usedExpenses.has(t.id)){data.reviewStatus='confirmed';data.fundNature='consumption';}
  if(a){data.date=a.month+'-01';delete data.occurredAt;data.category='生活费';data.fundNature='living_allowance';data.allowanceMonth=a.month;data.originalDate=t.date;}
  if(classes[t.id]?.kind==='bonus'){data.category='bonus';data.fundNature='gift';}
  projected.push({id:t.id,kind:'transaction',data,version:t.version||0,deleted:false});
 }
 return {tx,byId,projected,netSources,heldTransfers,reviews,waiting,groups,allowances,issues,partialCandidates,remaining,refundTotals,protectedIds,sourceFingerprint:offsetFingerprint(rows)};
}

export function offsetViewRows(rows,result,bookId='',scope='all',range=null){
 const kept=result.projected.filter(r=>!bookId||bookOf(r.data)===bookId),buckets=new Map();
 for(const t of result.netSources){if(bookId&&bookOf(t)!==bookId||range&&(t.date<range.start||t.date>range.end))continue;const m=t.date.slice(0,7);if(!buckets.has(m))buckets.set(m,{month:m,incomeCents:0,expenseCents:0,ids:[]});const b=buckets.get(m);b[t.type==='income'?'incomeCents':'expenseCents']+=t.remainingCents;b.ids.push(t.id);}
 for(const b of buckets.values()){const n=b.expenseCents-b.incomeCents;if(!n)continue;const date=range&&range.start>b.month+'-01'?range.start:b.month+'-01';kept.push({id:'offset_net_'+b.month+'_'+bookId,kind:'transaction',deleted:false,data:{date,type:n>0?'expense':'income',amountCents:Math.abs(n),currency:'CNY',fx:1,category:'转账净额',merchant:n>0?'普通转账净转出':'普通转账净转入',bookId:bookId||'unassigned',offsetSourceIds:b.ids,offsetMonth:b.month}});}
 const tx=scope==='all'?kept:kept.filter(r=>!['expense','refund'].includes(r.data.type)||(r.data.expenseScope||'regular')===scope);
 return {rows:[...rows.filter(r=>r.kind!=='transaction'),...tx],netMonths:[...buckets.values()].sort((a,b)=>a.month.localeCompare(b.month))};
}

async function decisionRecord(rows, prefix, identity, data){
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(identity));
 const id=prefix+Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
 const old=rows.find(r=>r.id===id);
 validateOffsetConfig(data);
 return {id,kind:'offsetConfig',version:old?.version||0,data};
}
export function reviewBundles(reviews,byId,filter='priority'){
 const bundles=new Map();
 for(const g of reviews){
  const covers=(condition)=>g.expenseIds.some(id=>condition(byId.get(id)||{}));
  const transfer=covers(t=>t.category==='转账'||/转账-转给/.test(t.merchant||''));
  const meituan=covers(t=>/美团/.test(t.merchant||''));
  const purchase=covers(t=>t.category==='购物'&&base(t)>=50000)||g.kind==='大额消费冲减';
  if(filter==='priority'&&!(g.priority>=2||purchase||g.offsetCents>=50000&&(transfer||meituan))||filter==='transfer'&&!transfer||filter==='meituan'&&!meituan||filter==='purchase'&&!purchase)continue;
  const key=[...g.incomeIds].sort().join('|');
  if(!bundles.has(key))bundles.set(key,{key,choices:[],rank:0,date:g.date,amount:g.offsetCents});
  const bundle=bundles.get(key);
  const rank=(g.priority>=2?4:0)+(transfer||meituan||purchase?2:0)+(g.offsetCents>=50000?1:0);
  bundle.rank=Math.max(bundle.rank,rank);bundle.choices.push(g);
 }
 return [...bundles.values()].sort((a,b)=>b.rank-a.rank||b.date.localeCompare(a.date)||b.amount-a.amount||a.key.localeCompare(b.key))
  .map(b=>({...b,choices:b.choices.sort((a,b)=>b.priority-a.priority||a.id.localeCompare(b.id))}));
}
export async function createOffsetDecision(rows,expenseIds,incomeIds,kind,state='approved',result=null){
 const cfg=active(rows,'offsetConfig').find(r=>r.id==='transfer_offset_config')||{};
 const r=result||computeOffsets(rows,cfg);
 const es=expenseIds.map(id=>r.byId.get(id)),is=incomeIds.map(id=>r.byId.get(id));
 if(es.some(t=>t?.type!=='expense')||is.some(t=>t?.type!=='income'))throw Error('请选择原支付和转入流水');
 const identity=key(es,is),signature=evidenceSignature(es,is,r.refundTotals);
 if(state==='approved'){
  const inconsistentInbox=r.waiting.some(w=>w.incomeIds.some(id=>incomeIds.includes(id))&&!w.incomeIds.every(id=>incomeIds.includes(id)));
  if(inconsistentInbox)throw Error('请完整选择这组已确认的分摊收款');
  const protectedPayment=is.some(t=>r.allowances.some(a=>a.id===t.id)||explicitBonus(t)||['bonus','allowance','transfer'].includes(cfg.classifications?.[t.id]?.kind)||['工资','兼职','利息','奖金'].includes(t.category)||t.fundNature==='earned_income');
  const alreadyUsed=r.groups.some(g=>g.id!==identity&&(g.expenseIds.some(id=>expenseIds.includes(id))||g.incomeIds.some(id=>incomeIds.includes(id))));
  if(protectedPayment||alreadyUsed||[...es,...is].some(t=>cfg.transactionOverrides?.[t.id]?.exclude))throw Error('已有归类或冲减关联，请先核对原流水');
  if(es.reduce((n,t)=>n+base(t)-(r.refundTotals.get(t.id)||0),0)<is.reduce((n,t)=>n+base(t),0))throw Error('拟冲减金额超过原支付扣除退款后的金额');
 }
 return decisionRecord(rows,'offset_decision_',identity,{engineVersion:OFFSET_VERSION,reviewDecision:{state,kind,expenseIds,incomeIds,signature,updatedAt:new Date().toISOString()}});
}
export async function createOffsetInbox(rows,incomeIds,kind='聚餐 / 分摊'){
 if(!incomeIds.every(id=>rows.some(r=>!r.deleted&&r.id===id&&r.kind==='transaction'&&r.data.type==='income')))throw Error('转入流水不存在');
 return decisionRecord(rows,'offset_inbox_',JSON.stringify([...incomeIds].sort()),{engineVersion:OFFSET_VERSION,reviewInbox:{incomeIds,kind}});
}
