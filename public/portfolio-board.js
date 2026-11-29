import {active,day} from './domain.js';
import {fundingBudget} from './funding.js';

export const portfolioTargets = Object.freeze([]);
const weights = {CNY:0,USD:0};
const nativeCurrencies = ['CNY','USD'];
const n = value => typeof value === 'number' && Number.isFinite(value);
const positive = value => n(value) && value > 0;
const isDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
const yen = new Intl.NumberFormat('zh-CN',{style:'currency',currency:'CNY',maximumFractionDigits:2});
const usd = new Intl.NumberFormat('zh-CN',{style:'currency',currency:'USD',maximumFractionDigits:2});
function round(value){return Math.round(value*100)/100;}
function escapeText(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
export function marketSymbol(input){
  let s=String(input||'').trim().toUpperCase();
  const cn=s.match(/^(?:(?:SH|SZ)\.?)?([0-9]{6})(?:\.(?:SH|SS|SZ))?$/);
  if(cn)return cn[1];
  s=s.replace(/\.US$/,'').replace(/\./g,'-');
  return /^[A-Z][A-Z0-9-]{0,11}$/.test(s)?s:'';
}
function rate(currency,record,market){
  if(currency==='CNY')return 1;
  if(currency==='USD'&&positive(market?.fx?.price))return market.fx.price;
  return positive(record.fx)?record.fx:null;
}
export function instrumentSymbol(p){
  const s=marketSymbol(p.symbol);
  if(!/^\d{6}$/.test(s))return s;
  const type=String(p.assetClass||'');
  if(/理财|货币基金|回购/.test(type))return '';
  if(type==='股票')return /^(?:00|30|60|68)/.test(s)?s:'';
  return /^(?:5\d|15|16|18)/.test(s)?s:'';
}
function quoteFor(p,market){
  const q=market?.quotes?.[instrumentSymbol(p)];
  return q&&positive(q.price)&&q.currency===(p.currency||'CNY')?q:null;
}
function baseMark(mark,date){
  if(!isDate(date)||!isDate(mark?.sessionDate)||mark.sessionDate>date||!positive(mark.price)||mark.stale||['missing','cached'].includes(mark.status))return null;
  if(mark.sessionDate<date)return mark.price;
  if(isDate(mark.valuationBaseDate)&&mark.valuationBaseDate<date&&positive(mark.valuationBasePrice))return mark.valuationBasePrice;
  return isDate(mark.previousDate)&&mark.previousDate<date&&positive(mark.previousClose)?mark.previousClose:null;
}
function fxDaily(currency,market,date){
  if(currency==='CNY')return [1,1];
  if(currency!=='USD')return null;
  const last=market?.fx,base=baseMark(last,date);
  return base===null?null:[last.price,base];
}

// Values are currency units. The native per-account snapshot contains uninvested cash only.
export function evaluatePortfolio(rows,selectedIds,market){
  const accounts=active(rows,'account').filter(a=>a.type==='investment'&&nativeCurrencies.includes(a.currency||'CNY'));
  const selected=accounts.filter(a=>selectedIds.includes(a.id));
  const byId=new Map(selected.map(a=>[a.id,a]));
  const investments=active(rows,'investment').filter(p=>byId.has(p.accountId));
  const live=investments.filter(p=>p.status!=='closed');
  const date=market?.valuationDate||null;
  const assets=portfolioTargets.map(target=>({...target,value:0}));
  const buckets={CNY:0,USD:0};
  let known=0,complete=!!selected.length,cash=0,other=0,manual=0,missing=0;
  let dayComplete=!!selected.length&&isDate(date),knownDay=0,coveredHoldings=0,priceEffect=0,fxEffect=0;
  let baseline=0;
  const dailyByCurrency={CNY:0,USD:0};
  const details=[];
  const movement=active(rows,'transaction').filter(t=>t.date===date);
  const accountsWithMoves=new Set(movement.flatMap(t=>[t.accountId,t.toAccountId]).filter(Boolean));
  if(investments.some(p=>p.status==='closed'&&(p.realizedDate===date||(!p.realizedDate&&p.asOf===date))))dayComplete=false;
  for(const a of selected){
    const c=a.currency||'CNY',r=rate(c,a,market);
    const amt=a.balanceKnown===false||!n(a.balanceCents)?null:a.balanceCents/100;
    if(amt===null||(amt!==0&&r===null)){
      complete=false;dayComplete=false;missing++;continue;
    }
    const v=amt*(r||0);
    known+=v;cash+=v;buckets[c]+=v;
    const f=fxDaily(c,market,date);
    if((c==='USD'||amt!==0) && (accountsWithMoves.has(a.id)||!isDate(a.asOf)||a.asOf>=date||(!f&&amt!==0))){
      dayComplete=false;
    }else if(amt!==0&&f){
      const fxMove=amt*(f[0]-f[1]);fxEffect+=fxMove;dailyByCurrency[c]+=fxMove;
      baseline+=amt*f[1];knownDay++;
    }
  }
  for(const p of live){
    const c=p.currency||'CNY',account=byId.get(p.accountId);
    const group=account.currency||'CNY',r=rate(c,p,market),q=quoteFor(p,market);
    const units=n(p.quantity)&&p.quantity>=0?p.quantity:null;
    const quoted=q!==null&&units!==null;
    const nominal=quoted?units*q.price:n(p.valueCents)?p.valueCents/100:null;
    const value=nominal===null||(!r&&nominal!==0)?null:nominal*(r||0);
    const key=instrumentSymbol(p),target=assets.find(s=>s.symbol===key&&s.currency===group&&s.currency===c);
    const item={id:p.id,name:p.name,account:account.name,symbol:key||String(p.symbol||''),currency:c,quoted,value,
      lastPrice:q?.price??null,previousPrice:q?.previousClose??null,quoteDate:q?.sessionDate??null,
      asOf:quoted?q.sessionDate:p.asOf,units,stale:!!q?.stale,day:null,priceEffect:null,fxEffect:null,
      source:q?.source||'',reason:''};
    if(value===null){complete=false;missing++;}
    else{
      known+=value;buckets[group]+=value;
      if(target)target.value+=value;else other+=value;
      if(!quoted&&value!==0)manual++;
    }
    const base=quoted?baseMark(q,date):null,f=fxDaily(c,market,date);
    if(!q)item.reason=key?'行情不可用':p.symbol?'按登记市值':'待绑定代码';
    else if(units===null)item.reason='待录入份额';
    else if(!isDate(p.quantitySince||p.asOf)||(p.quantitySince||p.asOf)>=date)item.reason='缺前收份额';
    else if(accountsWithMoves.has(account.id))item.reason='当日账户有流水';
    else if(base===null||!f)item.reason='缺可比行情';
    if(!item.reason){
      item.priceEffect=units*(q.price-base)*f[0];
      item.fxEffect=units*base*(f[0]-f[1]);
      item.day=item.priceEffect+item.fxEffect;
      baseline+=units*base*f[1];priceEffect+=item.priceEffect;fxEffect+=item.fxEffect;knownDay++;
      dailyByCurrency[group]+=item.day;
      if(units>0)coveredHoldings++;
    }else dayComplete=false;
    details.push(item);
  }
  const total=complete?known:null;
  for(const a of assets){
    a.target=total===null?null:total*a.weight;
    a.gap=total===null?null:a.target-a.value;
    a.actualWeight=positive(total)?a.value/total:null;
    a.drift=a.actualWeight===null?null:a.actualWeight-a.weight;
  }
  return {accounts,selected,assets,details,buckets,known,total,manual,missing,cash,other,date,
    dayComplete,knownDay,coveredHoldings,baseline,priceEffect,fxEffect,dailyByCurrency,day:dayComplete?priceEffect+fxEffect:null};
}
export function insightReturns(v){
  if(!v.coveredHoldings||!positive(v.baseline))return null;
  return {consent:true,localReturnPct:round(100*v.priceEffect/v.baseline),
    fxReturnPct:round(100*v.fxEffect/v.baseline),totalReturnPct:round(100*(v.priceEffect+v.fxEffect)/v.baseline)};
}

// New money first closes the cross-account gap; each account buys its fixed basket.
export function planContribution(view,input,method='original'){
  if(!(n(input)&&input>=0&&input<=1e11)||view.total===null)return null;
  input=round(input);
  const globalGoal=(view.total+input)*weights.USD;
  const global=round(Math.max(0,Math.min(input,globalGoal-view.buckets.USD)));
  const inflow={USD:global,CNY:round(input-global)};
  const lines={};
  const reserve={CNY:0,USD:0};
  for(const c of nativeCurrencies){
    const basket=view.assets.filter(t=>t.currency===c);
    const cents=Math.round(inflow[c]*100);
    const gaps=basket.map(t=>method==='gap'?Math.max(0,(view.total+input)*t.weight-t.value):t.weight);
    const sum=gaps.reduce((a,b)=>a+b,0);
    const spend=method==='gap'?Math.min(cents,Math.round(sum*100)):cents;
    const split=gaps.map(w=>sum>0?spend*w/sum:0);
    const amounts=split.map(x=>Math.floor(x));
    const order=split.map((x,i)=>({i,fraction:x-amounts[i]})).filter(x=>gaps[x.i]>0).sort((a,b)=>b.fraction-a.fraction);
    let leftover=spend-amounts.reduce((a,b)=>a+b,0);
    for(const {i} of order){if(leftover<=0)break;amounts[i]++;leftover--;}
    basket.forEach((t,i)=>{
      lines[t.symbol]=amounts[i]/100;
    });
    reserve[c]=(cents-amounts.reduce((a,b)=>a+b,0))/100;
  }
  return {inflow,lines,reserve};
}
const scopeKey='youshu.investment-board.v1';
const markets=new Map(),inFlight=new Map(),insights=new Map();
let visibleBoard=null;
let generation=0;
const modes=new Map();
function preferences(mode){
  if(modes.has(mode))return modes.get(mode);
  let p={ids:[],ai:false,method:'original'};
  try{
    const found=JSON.parse(localStorage.getItem(scopeKey+'.'+mode)||'null');
    if(found&&Array.isArray(found.ids))p={ids:found.ids.filter(s=>typeof s==='string'),ai:found.ai===true,method:found.method==='gap'?'gap':'original'};
  }catch{}
  modes.set(mode,p);
  return p;
}
function savePrefs(mode,p){
  modes.set(mode,p);
  if(mode!=='demo'){try{localStorage.setItem(scopeKey+'.'+mode,JSON.stringify(p));}catch{}}
}
function fetchedAt(value){
  if(!value)return '';
  const t=new Date(value);
  if(Number.isNaN(t.getTime()))return '';
  return t.toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
}
function sparkStatus(drift){
  if(drift===null)return {word:'待估值',kind:'pending'};
  if(Math.abs(drift)<0.01-1e-9)return {word:'接近目标',kind:'balanced'};
  return drift<0?{word:'低配',kind:'under'}:{word:'超配',kind:'over'};
}
function positiveMoney(v,formatter){return n(v)?(v>0?'+':'')+formatter.format(v):'—';}
function contributionText(plan){
  if(!plan)return '';
  return '本月投入人民币账户 '+yen.format(plan.inflow.CNY)+'、美元账户 '+yen.format(plan.inflow.USD)+' 人民币等值。'+(plan.reserve.CNY+plan.reserve.USD>0?'留作现金 '+yen.format(plan.reserve.CNY+plan.reserve.USD)+'。':'');
}
const marketPath='/api/local/investment-market';
function keyFor(state){
  const ids=new Set(state.prefs.ids);
  return [...new Set(active(state.rows,'investment')
    .filter(p=>p.status!=='closed'&&ids.has(p.accountId))
    .map(instrumentSymbol).filter(Boolean))]
    .filter(s=>!portfolioTargets.some(t=>t.symbol===s)&&s!=='TQQQ').sort().slice(0,32).join(',');
}
function current(state){return visibleBoard===state&&state.node.isConnected;}
function prepared(state){
  const key=keyFor(state),entry=state.mode==='demo'?null:markets.get(key);
  return {key,entry,view:evaluatePortfolio(state.rows,state.prefs.ids,entry?.market)};
}
function render(state){
  if(!current(state))return;
  const {key,entry,view:v}=prepared(state),m=entry?.market;
  const hidden=state.hidden;
  const money=(v,code='CNY')=>hidden?'••••':n(v)?(code==='USD'?usd:yen).format(v):'—';
  const signed=value=>hidden?'••••':positiveMoney(value,yen);
  const pct=x=>hidden?'••':n(x)?(x*100).toFixed(1)+'%':'—';
  const flags=new Set([...state.node.querySelectorAll('details[open][data-pb-panel]')].map(el=>el.dataset.pbPanel));
  const keyInput=state.node.querySelector('[data-pb-key]');
  const show=(id)=>flags.has(id)?' open':'';
  const status=state.mode==='demo'?'演示模式':state.error||(
    inFlight.has(key)?'正在更新行情':m?'行情检查于 '+(fetchedAt(m.asOf)||m.valuationDate||'—')+(m.mirrorCount?' · 含 Mac 公共行情镜像':''):'行情待更新');
  const hasSelection=v.selected.length>0;
  const amount=state.amount===''?null:Number(state.amount);
  const plan=planContribution(v,amount,state.prefs.method);
  const partial=!v.dayComplete&&v.coveredHoldings>0;
  const canShowDay=v.dayComplete||partial;
  const coverage=partial?` · ${v.coveredHoldings}/${v.details.length} 笔持仓`:'';
  const dailyCaption=!hasSelection?'选择投资账户后显示':!v.date?'等待可比行情':
    '估值日 '+escapeText(v.date)+(partial?coverage:v.dayComplete?' · 按登记份额估算':' · 缺可比行情或前收份额');
  const metric=(label,value,caption='')=>`<div class="pb-metric"><span>${label}</span><strong>${value}</strong>${caption?`<small>${caption}</small>`:''}</div>`;
  const incoming=hasSelection?v.missing?'余额或估值待补':v.manual?'含 '+v.manual+' 笔登记市值':'折合人民币':'请选择纳入的投资账户';
  const marketDisplay=positive(m?.fx?.price)?`1 美元 = ${m.fx.price.toFixed(4)} 元 · ${escapeText(m.fx.sessionDate||'')} ${m.fx.stale?'· 缓存 ':''}${escapeText(m.fx.source||'')}`:'美元兑人民币待更新';
  const deposits=hidden?'':`<div class="pb-deposit"><label>本月新增投入（元）<input type="number" data-pb-amount min="0" max="100000000000" step=".01" placeholder="输入金额" value="${escapeText(state.amount)}"></label><label>分配方式<select data-pb-method><option value="original">按原策略</option><option value="gap" ${state.prefs.method==='gap'?'selected':''}>优先补低配</option></select></label></div>`;
  const asOf=state.node.querySelector('[data-pb-amount]')===document.activeElement;
  const labelDiff=(x)=>!n(x)||hidden?'':(x>0?'少配 ':x<0?'多配 ':'')+money(Math.abs(x));
  const rows=v.assets.map(a=>{
    const status=sparkStatus(a.drift);
    return `<tr><th scope="row">${escapeText(a.name)}<small>${a.symbol} · ${a.currency}</small></th><td>${Math.round(a.weight*100)}%<small>${money(a.target)}</small></td><td>${hasSelection?money(a.value):'—'}<small>${pct(a.actualWeight)}</small></td><td><span class="pb-tag ${status.kind}">${status.word}</span><small>${labelDiff(a.gap)}</small></td><td data-pb-buy="${a.symbol}">${money(plan?.lines[a.symbol])}</td></tr>`;
  }).join('');
  const portfolioAccounts=v.accounts.map(a=>`<label class="pb-option"><input type="checkbox" data-pb-account="${escapeText(a.id)}" ${state.prefs.ids.includes(a.id)?'checked':''}>${escapeText(a.name)} <small>${escapeText(a.currency||'CNY')}</small></label>`).join('');
  const price=x=>n(x)?x.toLocaleString('zh-CN',{maximumFractionDigits:4}):'—';
  const detailRows=v.details.map(d=>`<tr><th scope="row">${escapeText(d.name)}<small>${escapeText(d.account)} · ${escapeText(d.symbol||'无代码')}</small></th><td>${price(d.lastPrice)} / ${price(d.previousPrice)}<small>${escapeText(d.currency)} · ${escapeText(d.quoteDate||'—')}</small>${d.source?`<small>${escapeText(d.source)}</small>`:''}</td><td>${money(d.value)}<small>${escapeText(d.quoted?(d.stale?'缓存行情':'市场行情'):'登记市值')} · ${escapeText(d.asOf||'—')}</small></td><td>${signed(d.day)}<small>${escapeText(d.reason||v.date||'')}</small></td><td><button type="button" data-pb-edit="${escapeText(d.id)}">${d.quoted?'编辑':'绑定 / 编辑'}</button></td></tr>`).join('');
  const needs=hasSelection&&v.details.some(d=>!d.quoted);
  const ai=state.local&&state.mode!=='demo'?`<details data-pb-panel="ai" class="pb-details"${show('ai')}><summary>DeepSeek 解读${m?.aiConfigured?' · 已配密钥':''}</summary><div class="pb-keyform">
    <label>本机 API 密钥 <input type="password" data-pb-key autocomplete="new-password" placeholder="${m?.aiConfigured?'已配置，可替换':'输入 DeepSeek API Key'}"></label>
    <button type="button" data-pb-save-key>保存密钥</button>${m?.aiConfigured?'<button type="button" data-pb-clear-key>清除本机密钥</button>':''}
    </div><label class="pb-option"><input type="checkbox" data-pb-ai ${state.prefs.ai?'checked':''} ${!m?.aiConfigured?'disabled':''}>刷新后自动解读（仅发送涨跌百分比，按 API 用量计费）</label>
    ${state.aiMessage?`<p role="status">${escapeText(state.aiMessage)}</p>`:''}</details>`:'';
  state.node.innerHTML=`<section class="card portfolio-board" aria-label="双账户投资看板">
    <div class="pb-header"><div><h2>投资看板</h2><small>${escapeText(status)}</small></div>
    ${state.mode!=='demo'?`<button type="button" data-pb-refresh ${inFlight.has(key)?'disabled':''}>刷新行情</button>`:''}</div>
    <details data-pb-panel="accounts" class="pb-details"${!hasSelection||flags.has('accounts')?' open':''}><summary>纳入的投资账户 · ${v.selected.length}</summary><div class="pb-select">${portfolioAccounts||'暂无人民币或美元投资账户'} <button data-action="add-account" type="button">添加账户</button></div></details>
    <div class="pb-numbers">${metric('投资账户总值',money(v.total),incoming)}${metric(partial?'已覆盖部分盈亏':'当日估算盈亏',signed(canShowDay?v.priceEffect+v.fxEffect:null),dailyCaption)}${metric(partial?'已覆盖价格变动':'价格变动',signed(canShowDay?v.priceEffect:null),'按登记份额 · 不含分红及费用')}${metric(partial?'已覆盖汇兑变动':'汇率变动',signed(canShowDay?v.fxEffect:null),marketDisplay)}</div>
    <div class="pb-accounttotals">${nativeCurrencies.map(c=>{
      const matched=v.selected.some(a=>(a.currency||'CNY')===c);
      const nativeValue=c==='USD'&&positive(m?.fx?.price)?' · '+money(v.buckets[c]/m.fx.price,'USD'):'';
      return `<div><strong>${c==='USD'?'美元':'人民币'}账户 · ${c==='USD'?30:70}%</strong><span>${matched?'折人民币 '+money(v.buckets[c])+nativeValue:'尚未纳入该币种账户'}${matched&&positive(v.total)?' · 实际 '+pct(v.buckets[c]/v.total):''}</span>${matched&&v.dayComplete?`<small>估值日盈亏 ${signed(v.dailyByCurrency[c])}</small>`:''}</div>`;
    }).join('')}</div>
    <div class="pb-header pb-sub"><h3>资产配置预算</h3>${deposits}</div>
    <div class="pb-scroll"><table><thead><tr><th>资产</th><th>目标占比 / 金额</th><th>已配置 / 占比</th><th>配置差额</th><th>本月投入</th></tr></thead><tbody>${rows}</tbody></table></div>
    <div class="pb-foot"><span>${v.missing?'已知现金':'账户现金'} ${hasSelection?money(v.cash):'—'}</span><span>其他及待归类持仓 ${hasSelection?money(v.other):'—'}</span></div>
    ${hidden?'':`<p data-pb-allocation class="pb-hint" ${plan?'':'hidden'}>${contributionText(plan)}</p>`}
    <details data-pb-panel="rules" class="pb-details"${show('rules')}><summary>投入与再平衡规则</summary><p>每月优先给低配账户补资金，账户内按目标比例买入。每年一月在各自账户内再平衡。单项偏离总账户目标满 1 个百分点变色提醒。</p></details>
    <details data-pb-panel="holdings" class="pb-details"${show('holdings')}><summary>持仓估值 · ${v.details.length}${needs?' · 有待绑定持仓':''}</summary>
    ${detailRows?`<div class="pb-scroll"><table><thead><tr><th>持仓</th><th>行情 / 前收</th><th>人民币市值 / 日期</th><th>估值日盈亏</th><th>持仓资料</th></tr></thead><tbody>${detailRows}</tbody></table></div>`:''}
    <button type="button" data-action="add-investment">添加持仓</button>
    </details>${ai}${!hidden&&state.prefs.ai&&state.insight?`<p class="pb-insight"><strong>${v.dayComplete?'估值日解读':'已覆盖部分解读'}</strong> ${escapeText(state.insight)}</p>`:''}
    </section>`;
  const newKey=state.node.querySelector('[data-pb-key]');
  if(keyInput&&newKey&&keyInput.value)newKey.replaceWith(keyInput);
  if(asOf&&!hidden)state.node.querySelector('[data-pb-amount]')?.focus({preventScroll:true});
}
async function refresh(state,force=false){
  if(state.mode==='demo'||!current(state))return;
  const key=keyFor(state),cached=markets.get(key);
  if(!force&&cached&&Date.now()-cached.time<60_000){
    await explain(state);return;
  }
  state.error='';
  if(!inFlight.has(key)){
    const path=marketPath+(key?'?symbols='+encodeURIComponent(key):'');
    const before=generation;
    const promise=Promise.resolve().then(()=>state.api(path)).then(market=>{
      if(!market?.quotes)throw Error('行情服务暂不可用');
      if(generation===before)markets.set(key,{market,time:Date.now()});return market;
    }).finally(()=>{if(generation===before)inFlight.delete(key);});
    inFlight.set(key,promise);
  }
  render(state);
  try{await inFlight.get(key);}
  catch{state.error=cached?'更新失败，显示上次行情':'行情暂不可用，显示登记市值';}
  if(!current(state)||keyFor(state)!==key)return;
  render(state);
  if(!state.error)await explain(state);
}
async function explain(state){
  const {entry,view:v}=prepared(state);
  if(!current(state)||state.hidden||!state.local||state.mode==='demo'||!state.prefs.ai||!entry?.market.aiConfigured)return;
  const payload=insightReturns(v);
  if(!payload){
    state.insight='';state.aiMessage='等待可比行情和前收份额。';render(state);return;
  }
  const signature=v.date+'|'+JSON.stringify(payload);
  state.explainSignature=signature;
  if(!insights.has(signature))insights.set(signature,Promise.resolve().then(()=>state.api('/api/local/investment-insight',payload)));
  try{
    const result=await insights.get(signature);
    if(!current(state)||!state.prefs.ai||state.hidden||state.explainSignature!==signature)return;
    state.insight=result.available?String(result.text||''):'';
    state.aiMessage=state.insight?'':String(result.error||'解读暂不可用');
    if(!result.available)insights.delete(signature);
  }catch{
    insights.delete(signature);
    if(!current(state)||state.explainSignature!==signature)return;
    state.insight='';state.aiMessage='解读暂不可用';
  }
  if(current(state))render(state);
}
async function configureKey(state,remove){
  const input=state.node.querySelector('[data-pb-key]');
  const key=remove?'':(input?.value||'').trim();
  if(!state.local||state.mode==='demo'||(!remove&&!key))return;
  input.value='';
  try{
    const answer=await state.api('/api/local/investment-ai-key',{key});
    if(typeof answer.aiConfigured!=='boolean')throw Error();
    for(const entry of markets.values())entry.market.aiConfigured=answer.aiConfigured;
    insights.clear();
    state.aiMessage=remove?(answer.aiConfigured?'本机密钥已清除，环境密钥仍可用。':'本机密钥已清除。'):'密钥已保存。';
    if(remove){state.prefs.ai=false;state.insight='';savePrefs(state.mode,state.prefs);}
    if(current(state))await refresh(state,true);
  }catch{state.aiMessage='密钥保存失败，请检查本机服务。';}
  if(current(state))render(state);
}
let listening=false;
function installFocusRefresh(){
  if(listening)return;
  listening=true;
  const resume=()=>{if(!document.hidden&&visibleBoard&&current(visibleBoard))refresh(visibleBoard);};
  document.addEventListener('visibilitychange',resume);
  window.addEventListener('focus',resume);
}
export function mountPortfolioBoard(node,{rows=[],api,mode='real',local=false,hidden=false,editHolding,monthlyContribution}){
  if(!node)return;
  installFocusRefresh();
  const prior=visibleBoard;
  const budget=n(monthlyContribution)?monthlyContribution:fundingBudget(rows,'month',day().slice(0,7)).investmentPlan/100;
  const state={node,rows,api,mode,local,hidden,editHolding,prefs:preferences(mode),error:'',
    amount:prior?.mode===mode?prior.amount:budget>0?String(budget):'',
    insight:'',aiMessage:'',explainSignature:''};
  visibleBoard=state;
  if(node.pbEvents)node.pbEvents.abort();
  const events=new AbortController();node.pbEvents=events;
  const on=(name,fn)=>node.addEventListener(name,fn,{signal:events.signal});
  on('click',event=>{
    const el=event.target.closest('button');
    if(!el)return;
    if(el.hasAttribute('data-pb-refresh'))refresh(state,true);
    if(el.hasAttribute('data-pb-edit'))editHolding?.(el.dataset.pbEdit);
    if(el.hasAttribute('data-pb-save-key'))configureKey(state,false);
    if(el.hasAttribute('data-pb-clear-key'))configureKey(state,true);
  });
  on('input',event=>{
    if(!event.target.hasAttribute('data-pb-amount'))return;
    state.amount=event.target.value;
    const {view}=prepared(state),amount=state.amount===''?null:Number(state.amount);
    const plan=planContribution(view,amount,state.prefs.method);
    for(const cell of node.querySelectorAll('[data-pb-buy]')){
      cell.textContent=plan?yen.format(plan.lines[cell.dataset.pbBuy]):'—';
    }
    const summary=node.querySelector('[data-pb-allocation]');
    if(summary){summary.textContent=contributionText(plan);summary.hidden=!plan;}
  });
  on('change',event=>{
    const el=event.target;
    if(el.hasAttribute('data-pb-method')){state.prefs.method=el.value==='gap'?'gap':'original';savePrefs(mode,state.prefs);render(state);return;}
    if(el.hasAttribute('data-pb-account')){
      const id=el.dataset.pbAccount,ids=new Set(state.prefs.ids);
      if(el.checked)ids.add(id);else ids.delete(id);
      state.prefs.ids=[...ids];savePrefs(mode,state.prefs);state.insight='';state.explainSignature='';
      render(state);refresh(state);return;
    }
    if(el.hasAttribute('data-pb-ai')){
      state.prefs.ai=el.checked;savePrefs(mode,state.prefs);state.insight='';state.aiMessage='';state.explainSignature='';
      render(state);if(el.checked)explain(state);
    }
  });
  render(state);
  refresh(state);
}
export function clearPortfolioBoardState(){
  generation++;
  if(visibleBoard?.node?.pbEvents)visibleBoard.node.pbEvents.abort();
  visibleBoard=null;
  for(const mode of new Set(['real','live','demo',...modes.keys()])){
    try{localStorage.removeItem(scopeKey+'.'+mode);}catch{}
  }
  modes.clear();markets.clear();inFlight.clear();insights.clear();
}

