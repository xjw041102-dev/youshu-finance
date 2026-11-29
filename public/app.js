let distributionMode='count';
import {initChartTips} from './visual-charts.js';
initChartTips();
import {createInvestmentView} from './investment-view.js';
import {createFinancePages,metricStrip} from './finance-pages.js';
import {paymentRows,totals,netExpense,direction,suspectReasons,accountName} from './ledger-model.js';
import {spendingAnalysis} from './spending-analysis.js';
import {financeReminderStatus} from './reminders.js';
import {fundingBudget} from './funding.js';
import {accounting,accountingRows,accountingBasis} from './accounting.js';
import {balanceForecast} from './balance-forecast.js';
import {createForecastCache,nextShanghaiDayDelay} from './forecast-cache.js';
import {mountPortfolioBoard,clearPortfolioBoardState} from './portfolio-board.js';
import {mountWealthProjection,prepareWealthProjection,clearWealthProjectionDrafts} from './wealth-projection.js';
import {forecastChart} from './forecast-chart.js';
import {createOffsetsUI} from './offsets-ui.js';
import {createFundingUI} from './funding-ui.js';
import {validateFundingGraph,goalBalance,assetNames} from './funding.js';
import {natureLabels,natureOf,natureOptions,expenseScopeOf,spendingRows,reviewReason,reviewQueue} from './planning.js';
import {liquidityPanel,bridgePanel,incomePanel} from './planning-ui.js';
import {analyticsData,donutChart,monthlyComposition,monthlyDrillRange,budgetScope,filteredTransactions} from './analytics.js';
import {dateRange,scopeSummary,colorOf} from './explore.js';
import {chartPanel,bindCharts,resetCharts} from './charts.js';
import {overlay,prepareImport,createLedgerLock,reconcilePending} from './operations.js';
import {LEDGER_START,configureLedgerStart,accountAssets,validateLedgerDate,books,bookName,bookOf,categories,incomeCategories,day,month,cents,money,validate,active,summarize,analysis,analysisText,recurringDate,budgetPeriod,budgetKey,budgetCategories} from './domain.js';
import {parseCSV,rowsToTransactions,markDuplicates,ocrCandidates} from './import.js';
import {holdingTags,configureTargets} from './investment-rules.js';
import {readXlsxFile} from './vendor.js';
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths={home:'M3 11 12 3l9 8M5 10v11h5v-7h4v7h5V10',transactions:'M5 5h14M5 12h14M5 19h14M2 5h.1M2 12h.1M2 19h.1',accounts:'M3 6h18v14H3zM3 6l14-3v3M16 12h5v4h-5z',budgets:'M12 3v9h9M20.5 15a9 9 0 1 1-11.5-11.5',investments:'M3 20h18M5 16l5-6 4 3 6-9M16 4h4v4',goals:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10M12 10v4M10 12h4',review:'M12 3l2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5z',settings:'M4 7h16M4 17h16M8 4v6M16 14v6',plus:'M12 5v14M5 12h14',arrow:'M7 17 17 7M7 7h10v10',down:'M7 7 17 17M7 17h10V7',cloud:'M6 18a5 5 0 1 1 1-10 6 6 0 0 1 11 2 4 4 0 0 1 0 8H6',device:'M3 4h18v13H3zM8 21h8M12 17v4',check:'m5 12 4 4L19 6',close:'M6 6l12 12M18 6 6 18',import:'M12 3v12M7 10l5 5 5-5M4 16v5h16v-5',wallet:'M3 6h18v14H3zM3 6l14-3v3M16 12h5v4h-5z',book:'M12 5C8 2 4 3 2 4v15c4-2 7-1 10 1 3-2 6-3 10-1V4c-3-1-6-2-10 1v15',clock:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3 2',shield:'m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6z',edit:'m4 16 12-12 4 4L8 20H4z',copy:'M8 8h13v13H8zM4 16H2V2h14v2'};
const icon=(name,size=20)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]||paths.wallet}"/></svg>`;
const nav=[['budgets','预算'],['home','账户'],['transactions','流水'],['investments','投资']];
let offsetDrill=false,budgetTab='budget',basis='raw',searchComposing=false,searchTimer,transactionLimit=100;
let lastAccount='';try{lastAccount=localStorage.getItem('youshu-public-last-account')||'';}catch{}
let transactionAccount='',investmentAccount='',filterCategory='',filterCategoryGroup=[],budgetMode='month',spendScope='all',filterNature='',reviewOnly=false,sortOrder='date';
let rangeMode='all',rangeAnchor=day(),rangeStart=month()+'-01',rangeEnd=day(),chartMetric='net',selectedAccounts=[];
let syncCursor=null,investmentTab='board';
let db,rows=[],pending=[],runtime={},page='budgets',selectedMonth=month(),selectedBook='',local=false,authorized=false,syncing=false,online=false,lastSync='',demo=false,filterType='',search='',hideMoney=false,candidates=[],pairCode='',importing=false,loading=true,importGeneration=0,ledgerLock;
const investmentLinks={board:'#investments',projection:'#investments/projection',holdings:'#investments/holdings'};
const initialInvestmentTab=Object.keys(investmentLinks).find(key=>investmentLinks[key]===location.hash);
if(initialInvestmentTab){page='investments';investmentTab=initialInvestmentTab;}
const fmt=n=>hideMoney?'••••':money(n);
const fundingUI=createFundingUI({getRows:()=>visible(),getAnalysisRows:()=>paymentRows(visible()),fmt,modal,close,render,edit:recordForm,getMonth:()=>selectedMonth,setMonth:m=>{selectedMonth=m;},toast,navigate:p=>{page=p;render();},persist:saveFunding});
const financePages=createFinancePages({rows:()=>paymentRows(visible()),month:()=>selectedMonth,fmt,modal,close,render,save:saveFunding,edit:recordForm,toast,table:txTable,download});
const investmentView=createInvestmentView({rows:()=>paymentRows(visible()),api,modal,render,hidden:()=>hideMoney,demo:()=>demo,edit:id=>recordForm('investment',id)});
const offsetsUI=createOffsetsUI({getRows:visible,fmt,modal,close,render,toast,persist:saveFunding,getRange:currentRange,getBook:()=>selectedBook,getScope:()=>spendScope,getMetric:()=>chartMetric,isHidden:()=>hideMoney,getBasis:()=>basis,setBasis:v=>{basis=v;offsetDrill=v==='net';}});
async function saveFunding(items){
 if(demo)throw Error('演示模式不会保存');
 if(!authorized&&!rows.length)throw Error('请先连接设备');
 await ledgerLock(async()=>{
  const before=visible(),ops=items.map(item=>{const old=before.find(r=>r.id===item.id);if(old&&item.version!==old.version)throw Error('记录已被更新，请重新打开');validate(item.kind,item.data);return {kind:item.kind,id:item.id||crypto.randomUUID(),data:item.data,deleted:!!item.deleted,baseVersion:item.version||0,opId:crypto.randomUUID()};});
  validateFundingGraph(overlay(before,ops),before);pending.push(...ops);await save();
 });
 await sync(true);
 const failed=pending.find(op=>items.some(i=>i.id===op.id)&&(op.error||op.conflict));
 if(failed)throw Error(failed.error||'记录有冲突，请到设置核对');
}

async function openDB(){return new Promise((resolve,reject)=>{const r=indexedDB.open('youshu-public-finance',1);r.onupgradeneeded=()=>r.result.createObjectStore('state');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function get(k){return new Promise((resolve,reject)=>{const r=db.transaction('state').objectStore('state').get(k);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function put(k,v){return new Promise((resolve,reject)=>{const t=db.transaction('state','readwrite');t.objectStore('state').put(v,k);t.oncomplete=resolve;t.onerror=()=>reject(t.error);});}
let forecastRefreshFrame=0;
const ledgerEvents=typeof BroadcastChannel==='function'?new BroadcastChannel('youshu-public-ledger-updates'):null;
async function save(){
 await put('ledger',{rows,pending,lastSync,runtime,syncCursor});
 ledgerEvents?.postMessage('saved');
 refreshForecastPanel();
 scheduleWealthRefresh();
}
function scheduleWealthRefresh(){
 if(forecastRefreshFrame||!$('#investment-projection'))return;
 forecastRefreshFrame=requestAnimationFrame(()=>{forecastRefreshFrame=0;refreshWealthPanel();});
}
ledgerEvents?.addEventListener('message',async event=>{
 if(event.data!=='saved'||!ledgerLock||syncing||demo||!$('#investment-projection'))return;
 await ledgerLock(()=>{});
 if(!rows.length&&!pending.length&&!authorized){render();return;}
 scheduleWealthRefresh();
});
function visible(){const value=demo?demoRows():overlay(rows,pending);configureLedgerStart(value);configureTargets(value);return value;}
function hydrate(cached){rows=cached.rows||[];pending=cached.pending||[];runtime=cached.runtime||{};lastSync=cached.lastSync||'';syncCursor=cached.syncCursor??null;configureLedgerStart(overlay(rows,pending));configureTargets(overlay(rows,pending));}
function toast(text){$('#toast').textContent=text;$('#toast').style.display='block';clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').style.display='none',4200);}
async function api(path,data){
 const marketRequest=path.startsWith('/api/local/investment-')||path.startsWith('/api/market-');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),marketRequest?45000:15000);
 try{const r=await fetch(path,{method:data===undefined?'GET':'POST',credentials:'same-origin',headers:data===undefined?{}:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data),signal:controller.signal});let value;try{value=await r.json();}catch{throw Error('服务返回格式不正确');}if(!r.ok&&r.status!==409){if(r.status===401)authorized=false;const e=Error(value.error||'网络暂时不可用');e.status=r.status;throw e;}return value;}
 catch(e){if(e.name==='AbortError')throw Error(marketRequest?'行情或解读连接超时，可稍后刷新':'连接超时，未同步修改仍保存在本机');throw e;}finally{clearTimeout(timer);}
}
function replace(r){if(!r)return;rows=rows.filter(x=>x.id!==r.id);rows.push(r);}
async function sync(quiet=false){if(syncing||demo)return;const wasOnline=online,wasAuthorized=authorized,wasLoading=loading,previousCursor=syncCursor;let unchanged=false;syncing=true;try{await ledgerLock(async()=>{
 const status=await api('/api/device/status');local=false;authorized=['owner','device'].includes(status.status);if(!authorized){online=true;return;}
 const c=await api('/api/context'+(syncCursor===null?'':'?after='+syncCursor));
 unchanged=quiet&&!wasLoading&&wasOnline&&!c.offline&&wasAuthorized===authorized&&c.delta&&!c.rows.length&&!pending.length&&previousCursor===c.cursor&&lastSync.slice(0,10)===new Date().toISOString().slice(0,10)&&runtime.localPending===c.runtime?.localPending;
 if(unchanged)return;
 if(c.delta){const map=new Map(rows.map(r=>[r.id,r]));for(const r of c.rows)map.set(r.id,r);rows=[...map.values()];}else rows=c.rows;
 runtime=c.runtime;configureLedgerStart(overlay(rows,pending));configureTargets(overlay(rows,pending));online=!c.offline;if(online)pending=reconcilePending(rows,pending);syncCursor=c.offline?null:(c.cursor??null);if(online)lastSync=new Date().toISOString();await save();
 const seenIds=new Set();const bulk=pending.filter(p=>{if(p.conflict||p.error||p.kind==='account'&&p.deleted||seenIds.has(p.id))return false;seenIds.add(p.id);return true;});
 if(bulk.length){let result;try{result=await api('/api/commit-batch',{operations:bulk});}catch(e){if([400,422].includes(e.status)){for(const op of bulk)op.error=e.message;await save();}throw e;}if(result.conflict){for(const op of bulk){op.conflict=true;op.remote=rows.find(r=>r.id===op.id);}await save();toast('本机修改存在冲突，请到设置核对');return;}if(!result.ok)throw Error(result.error||'批次尚未确认，修改保留在本机');for(const r of result.records||[])replace(r);const sent=new Set(bulk.map(o=>o.opId));pending=pending.filter(o=>!sent.has(o.opId));await save();}
 if(!online)return;
 for(const op of [...pending]){if(op.conflict||op.error)break;if(!(op.kind==='account'&&op.deleted))continue;try{const result=await api('/api/commit',op);if(result.conflict){op.conflict=true;op.remote=result.record;await save();toast('另一台设备修改了同一条记录，请到设置处理冲突');break;}replace(result.record);pending=pending.filter(p=>p.opId!==op.opId);await save();}catch(e){if([400,422].includes(e.status)){op.error=e.message;await save();}throw e;}}
 });}catch(e){online=false;if(!quiet)toast(e.message);}finally{syncing=false;loading=false;if(unchanged){}else if(($('#forecast-content')||$('#investment-projection')) && (authorized || rows.length || pending.length) && !pending.some(p=>p.conflict||p.error) && !$('#main > .notice:not(.demo)')){renderHeader();refreshForecastPanel();scheduleWealthRefresh();}else if(!$('#dialog').open&&!document.activeElement?.matches('input,select,textarea'))render();else {renderHeader();refreshForecastPanel();scheduleWealthRefresh();}}}
async function queue(kind,data,id,deleted=false,expectedVersion){
 if(demo){toast('演示数据仅供查看，请退出演示后记账');return false;}
 if(!authorized&&!rows.length&&!pending.length)throw Error('请先连接设备');validate(kind,data);validateLedgerDate({kind,data,deleted});
 const old=visible().find(r=>r.id===id),baseVersion=expectedVersion??old?.version??0;
 return ledgerLock(async()=>{const before=visible(),current=before.find(r=>r.id===id);if(current&&current.version!==baseVersion)throw Error('记录已被更新，请重新打开');const op={id:id||crypto.randomUUID(),kind,data,deleted,baseVersion,opId:crypto.randomUUID()};validateFundingGraph(overlay(before,[op]),before);pending.push(op);await save();return true;});
}
function navButton(id,label){return `<button class="nav-item ${page===id?'active':''}" data-nav="${id}">${icon(id)}<span>${label}</span>${page===id?'<i class="nav-dot"></i>':''}</button>`;}
const mobileTabs=nav;
function renderMobileNav(){
 const bar=$('#mobile-nav');
 if(!bar.children.length)bar.innerHTML=mobileTabs.map(([id,label])=>`<button type="button" data-nav="${id}">${icon(id)}<span>${label}</span></button>`).join('');
 for(const b of bar.children){const selected=b.dataset.nav===page||!b.dataset.nav&&!mobileTabs.some(([id])=>id===page);b.classList.toggle('active',selected);if(selected)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');}
}
function mobileMore(){
 modal('更多页面',`<div class="mobile-page-menu">${[...nav,['settings','设置与同步']].filter(([id])=>!mobileTabs.some(([tab])=>tab===id)).map(([id,label])=>`<button type="button" data-nav="${id}" ${page===id?'aria-current="page"':''}>${icon(id,24)}<span>${label}</span></button>`).join('')}</div>`);
}
const scopedPage=()=>['home','transactions','budgets','review','analytics'].includes(page)&&!(page==='budgets'&&budgetTab!=='budget');
function renderHeader(){
 const title=nav.find(n=>n[0]===page)?.[1]||'设置与同步',status=demo?'演示账本':loading?'正在连接':syncing?'正在同步':pending.some(p=>p.conflict||p.error)?'需要处理':pending.length||runtime.localPending?`${Math.max(pending.length,runtime.localPending||0)} 笔待同步`:online&&authorized?(runtime.standalone?'已保存':'已同步'):authorized||rows.length?'离线保存':'尚未连接';
 $('#header').innerHTML=`<h1>${title}</h1><div class="actions"><span class="sync-pill ${!online?'warn':''}" data-sync-status="${['已保存','已同步'].includes(status)?'ready':'other'}">${status}</span>${page==='transactions'?'<button data-action="import">导入账单</button><button class="primary" data-action="add-transaction">记一笔</button><button data-action="export-csv">导出流水</button>':''}<button class="icon-only" data-nav="settings" aria-label="设置与同步">${icon('settings',18)}</button></div>`;
}
function render(){
 const hash=page==='investments'?investmentLinks[investmentTab]:Object.values(investmentLinks).includes(location.hash)?'':location.hash;
 if(hash!==location.hash)history.replaceState(null,'',location.pathname+location.search+hash);
 resetCharts();document.body.dataset.page=page;renderHeader();$('#sidebar').innerHTML=`<div class="brand"><img src="/icon.svg" alt=""><div><strong>有数</strong><small>个人财务管理</small></div></div><div class="nav-label">我的财务</div>${nav.map(([id,label])=>navButton(id,label)).join('')}<div class="sidebar-bottom">${navButton('settings','设置与同步')}<div class="sidebar-note">收支 · 资产 · 预算</div></div>`;renderMobileNav();
 if(loading&&!rows.length&&!pending.length&&!demo){$('#main').innerHTML='<section class="card welcome"><h2>正在连接账本…</h2><p>正在读取本机记录并检查同步状态。</p></section>';return;}
 if(!demo&&!authorized&&!rows.length&&!pending.length&&page!=='settings'){$('#main').innerHTML=welcome();return;}
 if(!demo&&authorized&&!visible().length&&page!=='settings'){$('#main').innerHTML=onboardingView();return;}
 const banner=demo?`<div class="notice demo"><span>演示账本 · 以下数字均为虚构，不会写入你的正式数据</span><button class="link small" data-action="exit-demo">退出演示</button></div>`:pending.some(p=>p.conflict||p.error)?'<div class="notice">有修改需要处理，其他设备暂时看不到这些更改。<button class="link" data-nav="settings">查看详情 →</button></div>':'';
 const views={home:homeView,transactions:transactionsView,accounts:accountsView,budgets:budgetsView,analytics:analyticsView,investments:investmentsView,review:reviewView,settings:settingsView};$('#main').innerHTML=banner+(views[page]||homeView)();bindCharts($('#main'));
 if(page==='investments')investmentView.bind();
}
function currentRange(){return dateRange(rangeMode,rangeAnchor,rangeStart,rangeEnd);}
function rangeLabel(){const r=currentRange();return r.start===r.end?r.start:r.start+' — '+r.end;}
function periodPicker(){
 const y=Number(rangeAnchor.slice(0,4)),m=rangeAnchor.slice(5,7),years=Array.from({length:Number(day().slice(0,4))-Number(LEDGER_START.slice(0,4))+1},(_,i)=>Number(day().slice(0,4))-i);
 let fields=rangeMode==='all'?'':rangeMode==='year'?`<select id="range-year" aria-label="选择年份">${opts(years.map(y=>[y,y+'年']),y)}</select>`:rangeMode==='month'?`<select id="range-year" aria-label="选择年份">${opts(years.map(y=>[y,y+'年']),y)}</select><select id="range-month" aria-label="选择月份">${opts(Array.from({length:12},(_,i)=>{const n=i+1;return [String(n).padStart(2,'0'),n+'月'];}),m)}</select>`:rangeMode==='custom'?`<label>从<input id="range-start" type="date" min="1900-01-01" max="${day()}" value="${rangeStart}" aria-label="开始日期"></label><label>至<input id="range-end" type="date" min="1900-01-01" max="${day()}" value="${rangeEnd}" aria-label="结束日期"></label><button class="small" data-action="apply-range">应用</button>`:`<input id="range-anchor" type="date" min="1900-01-01" max="${day()}" value="${rangeAnchor}" aria-label="${rangeMode==='week'?'选择这一周中的日期':'选择具体日期'}">`;
 return `<div class="period-picker"><select id="range-mode" aria-label="时间跨度">${opts([['all','成立以来'],['day','日'],['week','周'],['month','月'],['year','年'],['custom','自定义']],rangeMode)}</select>${fields}<span>${rangeLabel()}</span></div>`;
}
function intro(title,text,extra='month'){return `<div class="page-intro"><div><h2>${title}</h2><p>${text}</p></div>${extra==='month'?(['home','transactions','accounts','analytics'].includes(page)?periodPicker():`<select id="month" aria-label="选择月份">${opts([...new Set([month(),selectedMonth,...active(visible(),'transaction').map(t=>t.date.slice(0,7))])].sort().reverse(),selectedMonth)}</select>`):extra}</div>${['home','transactions','accounts','analytics'].includes(page)?scopePicker():''}`;}
function analyticalRows(){return accountingRows(visible(),page==='transactions'&&!offsetDrill?'raw':basis,spendScope);}
function basisPicker(){return `<div class="accounting-picker section-tabs" role="group" aria-label="统计口径"><button data-basis="net" aria-pressed="${basis==='net'}">个人净消费</button><button data-basis="raw" aria-pressed="${basis==='raw'}">原始收付</button></div>`;}
function pendingNotice(){const r=page==='budgets'||page==='review'?dateRange('month',selectedMonth+'-01'):currentRange(),list=accounting(visible()).pending.filter(t=>t.date>=r.start&&t.date<=r.end&&(!selectedBook||bookOf(t)===selectedBook));return basis==='net'&&list.length?`<div class="review-queue-strip"><span>用途待核 ${list.length} 笔 · 待核转出 ${fmt(list.filter(t=>t.type==='expense').reduce((n,t)=>n+(t.remainingCents??t.amountCents),0))}</span><button data-action="review-largest">核对用途</button></div>`:'';}
function scopePicker(){return '';}
function rangeSummary(accountIds=page==='transactions'&&transactionAccount?[transactionAccount]:[]){return scopeSummary(analyticalRows(),currentRange(),{bookId:accountIds.length?'':selectedBook,accountIds});}
const categoryStyle=c=>{const [tone,tint]=colorOf(c);return `--tone:${tone};--tint:${tint}`;};
function empty(title,desc,action,label){return `<div class="empty">${icon('wallet',30)}<strong>${title}</strong>${desc}${action?`<br><button class="small" data-action="${action}">${label}</button>`:''}</div>`;}
function welcome(){return `<div class="card welcome"><img src="/icon.svg" alt="有数"><h2>连接个人账本</h2><p>统一管理收支、预算、资产与储蓄目标。<br>连接你自己的账本，手机与电脑共享每一次更新。</p><div class="actions"><button class="primary" data-action="pair">连接这台设备</button><button data-action="demo">先看看演示</button></div><p class="help">在已连接的电脑上打开「设置与同步」，核对并允许此设备。<br>首次部署请按使用指南初始化设备授权。</p>${pairCode?`<strong class="pair-code">${esc(pairCode)}</strong><button data-action="sync">已在电脑允许，检查连接</button>`:''}</div>`;}
function txTable(txs,limit=Infinity,order='date'){const allTransactions=active(visible(),'transaction');const as=new Map(active(visible(),'account').map(a=>[a.id,accountName(a)]));if(!txs.length)return '<p class="empty-chart">暂无收支记录</p>';return `<div class="table-wrap"><table><thead><tr><th>交易</th><th>分类</th><th>日期</th><th class="num">金额</th><th></th></tr></thead><tbody>${[...txs].sort((a,b)=>(order==='amount'?b.amountCents*(b.fx||1)-a.amountCents*(a.fx||1):0)||b.date.localeCompare(a.date)||(b.occurredAt||'').localeCompare(a.occurredAt||'')).slice(0,limit).map(t=>`<tr class="transaction-row" style="${categoryStyle(t.category)}"><td><span class="transaction-dot"></span><strong>${esc(t.merchant||({income:'收入',expense:'支出',transfer:'转账',refund:'退款'}[t.type]))}</strong><span class="subtext">${esc(bookName(bookOf(t)))} · ${esc(t.type==='transfer'?(as.get(t.accountId)||'外部账户')+' → '+(as.get(t.toAccountId)||'外部账户'):(as.get(t.accountId)||'未指定支付账户'))}</span></td><td><span class="badge category-badge" style="${categoryStyle(t.category)}">${esc(t.type==='transfer'?natureLabels[natureOf(t)]:t.category)}</span><span class="subtext">${t.purpose?esc(t.purpose)+' · ':''}${esc(natureLabels[natureOf(t)])}${['expense','refund'].includes(t.type)&&expenseScopeOf(t,allTransactions)==='oneoff'?' · 一次性大额':''}${reviewReason(t)?' · 待确认':''}</span></td><td class="muted">${esc(t.date)}${t.occurredAt?`<span class="subtext">${esc(t.occurredAt.slice(11,16))}</span>`:''}</td><td class="num ${['income','refund'].includes(t.type)?'positive':''}">${t.type==='expense'?'−':t.type==='transfer'?'↔':'+'}${hideMoney?'••••':money(t.amountCents,t.currency)}${t.currency!=='CNY'?`<span class="subtext">折合 ${fmt(Math.round(t.amountCents*t.fx))}</span>`:''}</td><td>${offsetDrill&&page==='transactions'?`<button class="link small" data-offset-record="${esc(JSON.stringify(t.offsetSourceIds||[t.id]))}">冲减细则</button>`:`<button class="link small" data-edit="${esc(t.id)}" title="编辑交易">${icon('edit',14)}</button><button class="link small" data-mark-review="${esc(t.id)}">待核对</button>`}</td></tr>`).join('')}</tbody></table></div>`;}
function coverageNotice(){
 const r=['home','transactions','accounts'].includes(page)?currentRange():dateRange('month',selectedMonth+'-01');const list=active(visible(),'importBatch').filter(b=>(!selectedBook||b.bookId===selectedBook)&&b.startDate<=r.end&&b.endDate>=r.start);
 if(!list.length)return '<div class="notice coverage">当前范围尚无完整导入证明；没有记录不等于实际没有收支。</div>';
 return '<div class="notice coverage">'+list.map(b=>`<strong>${esc(bookName(b.bookId))} · ${esc(b.startDate)}—${esc(b.endDate)}</strong> · ${b.transactionCount} 笔${b.pendingCount?' · '+b.pendingCount+' 笔待确认':''}${b.cutoffNote?' · '+esc(b.cutoffNote):''}`).join('<br>')+(!selectedBook&&!active(visible(),'transaction').some(t=>t.bookId==='alipay')?' · 支付宝尚未导入':'')+'</div>';
}
function bookComparison(s){return `<section class="card section-space"><div class="card-heading"><h3>同期账本汇总</h3><span>${rangeLabel()} · 点击账本查看账户</span></div><div class="table-wrap"><table><thead><tr><th>账本</th><th>已录笔数</th><th class="num">收入</th><th class="num">净支出</th><th class="num">结余</th></tr></thead><tbody>${s.byBook.filter(b=>b.id!=='unassigned'||b.count).map(b=>`<tr><td><button class="book-link" data-book-account="${b.id}">${esc(b.name)} ↗</button></td><td>${b.count?b.count+' 笔':'尚未导入'}</td><td class="num">${b.count?fmt(b.income):'—'}</td><td class="num">${b.count?fmt(b.spend):'—'}</td><td class="num">${b.count?fmt(b.net):'—'}</td></tr>`).join('')}</tbody></table></div></section>`;}
function homeView(){
 const modes=`<div class="flow-toolbar"><div class="section-tabs"><button data-flow="account-all" aria-pressed="${!financePages.showConsumption&&financePages.accountMode==='all'}">合并账户</button><button data-flow="account-each" aria-pressed="${!financePages.showConsumption&&financePages.accountMode==='each'}">分账户</button></div><button data-flow="consumption" aria-pressed="${financePages.showConsumption}">消费分析</button>${periodPicker()}${scopePicker()}</div>`;
 const r=spendingRows(paymentRows(visible()),spendScope);
 if(financePages.showConsumption)return modes+spendingAnalysis(r,currentRange(),fmt,distributionMode);
 if(financePages.accountMode==='each')return modes+accountsView();
 const s=scopeSummary(r,currentRange()),cats=Object.entries(s.byCategory).sort((a,b)=>b[1]-a[1]);
 const cur=Math.min(financePages.rankPage,Math.max(0,Math.ceil(cats.length/6)-1)),ranks=cats.slice(cur*6,cur*6+6);
 return modes+metricStrip([['净资产',s.accounts.length&&s.accounts.every(a=>a.balanceKnown!==false)?fmt(s.netWorth):'待补余额'],['净变化额',fmt(s.net)],['总收入',fmt(s.income)],['总支出',fmt(s.spend)]])+chartPanel(r,currentRange(),{metric:chartMetric},'收支趋势',hideMoney)+
 `<section class="card section-space"><h3>支出分类</h3><div class="expense-pair"><div class="flow-ring">${donutChart(cats,fmt)}</div><div>${ranks.map(([c,n],i)=>`<button class="link ranked" data-spend-category="${esc(c)}" data-from="${currentRange().start}" data-until="${currentRange().end}"><small>${cur*6+i+1}</small><span class="tag" style="--tag:${colorOf(c)[0]}">${esc(c)}</span><b>${fmt(n)}</b></button>`).join('')}<div class="actions"><button data-flow="rank-prev" ${cur?'':'disabled'}>上一页</button><button data-flow="rank-next" ${(cur+1)*6<cats.length?'':'disabled'}>下一页</button></div></div></div></section>`+fundingUI.assetsPanel(true);
}
function transactionList(){
 let list=scopeSummary(spendingRows(paymentRows(visible()),spendScope),currentRange(),{bookId:selectedBook,accountIds:transactionAccount?[transactionAccount]:[]}).tx;
 if(filterType)list=list.filter(t=>direction(t)===filterType);
 if(filterCategory.startsWith('nature:'))list=list.filter(t=>natureOf(t)===filterCategory.slice(7));
 else if(filterCategory==='__group__')list=list.filter(t=>filterCategoryGroup.includes(t.category));
 else if(filterCategory)list=list.filter(t=>t.category===filterCategory);
 return filteredTransactions(list,{search});
}
function txMetrics(list){const s=totals(list);return metricStrip([['笔数',s.count+' 笔'],['净收支',fmt(s.net)],['总收入',fmt(s.income)],['总支出',fmt(s.expense)]]);}
function transactionsView(){
 const r=paymentRows(visible()),tx=active(r,'transaction'),list=transactionList(),cats=[...new Set(tx.map(t=>t.category).filter(Boolean))].sort();
 const names=new Set(cats);
 const extra=Object.entries(natureLabels).filter(([,label])=>!names.has(label)).map(([k,v])=>['nature:'+k,v]);
 return `<div class="flow-toolbar ledger-tools">${periodPicker()}<select id="book-scope" aria-label="账本">${opts([['','全部账本'],...books],selectedBook)}</select><select id="filter-type" aria-label="收支方向">${opts([['','收支'],['income','收入'],['expense','支出']],filterType)}</select><select id="filter-category" aria-label="分类">${opts([['','全部分类'],...(filterCategory==='__group__'?[['__group__','所选分类']]:[]),...cats,...extra],filterCategory)}</select><select id="sort-order" aria-label="排序">${opts([['date','按日期'],['amount','金额从大到小']],sortOrder)}</select><input id="search" type="search" value="${esc(search)}" placeholder="搜索商户或备注"></div>
 <div id="transaction-summary">${txMetrics(list)}</div><button class="queue-entry" data-flow="queue"><b>待核对收支</b><span>${suspectReasons(tx).size} 笔　›</span></button>
 <section class="card" id="transaction-results">${transactionResults(list)}</section>`;
}
function accountsView(){
 const rows=paymentRows(visible()),accounts=active(rows,'account');selectedAccounts=selectedAccounts.filter(id=>accounts.some(a=>a.id===id));const selected=selectedAccounts.length?accounts.filter(a=>selectedAccounts.includes(a.id)):accounts;
 const r=currentRange(),summary=scopeSummary(spendingRows(rows,spendScope),r,{accountIds:selectedAccounts});
 return `<div class="account-toolbar"><button class="primary" data-action="add-account">添加账户</button><button data-action="all-accounts" class="${selectedAccounts.length?'':'selected-tab'}">全部账户</button>${accounts.map(a=>`<label class="account-chip book-${a.bookId||'other'}"><input type="checkbox" data-account-scope="${esc(a.id)}" ${!selectedAccounts.length||selectedAccounts.includes(a.id)?'checked':''}>${esc(accountName(a))}</label>`).join('')}</div>${liquidityPanel(rows,selectedAccounts,fmt,summary)}<div class="grid equal-col account-grid">${selected.map(a=>{const s=scopeSummary(spendingRows(rows,spendScope),r,{accountIds:[a.id]}),assets=accountAssets(rows,a);return `<section class="card account-card book-${a.bookId||'other'}"><div class="account-name"><strong>${esc(accountName(a))}</strong><span class="badge">${esc(bookName(a.bookId||'unassigned'))}账本</span></div><div class="label">${a.balanceKnown===false?'尚未填写余额':'资产快照 · '+esc(a.asOfAt?a.asOfAt.slice(0,16).replace('T',' '):a.asOf)}</div><div class="value">${a.balanceKnown===false?'待补余额':hideMoney?'••••':fmt(assets.total)}</div>${assets.positions.length?`<div class="asset-breakdown"><span>${esc(a.cashLabel||'现金')} <b>${fmt(assets.cash)}</b></span><span>投资持仓 <b>${fmt(assets.invested)}</b></span><button class="link small" data-account-investments="${a.id}">查看持仓 ↗</button></div>`:''}${a.openingAssetsCents!==undefined?`<div class="asset-breakdown"><span>初始资产 · ${a.openingAssetsDate||'日期待补'} <b>${fmt(Math.round(a.openingAssetsCents*(a.fx||1)))}</b></span></div>`:''}<div class="account-stats"><span>收入 <b>${fmt(s.income)}</b></span><span>净支出 <b>${fmt(s.spend)}</b></span><span>${s.tx.length} 笔流水</span></div><div class="list-line"><button class="link small" data-account-transactions="${esc(a.id)}">查看流水 ↗</button><button class="link small" data-edit="${esc(a.id)}">${a.balanceKnown===false?'补充余额':'更新账户'}</button></div></section>${chartPanel(spendingRows(rows,spendScope),r,{metric:chartMetric,accountIds:[a.id]},accountName(a)+' · 趋势',hideMoney)}`;}).join('')}</div>${!accounts.length?empty('还没有账户','建立账户后，导入的流水会关联到对应账户。','add-account','添加账户'):''}`;
}
function budgetPicker(){const year=selectedMonth.slice(0,4),years=[...new Set([year,String(Number(day().slice(0,4))+1),...Array.from({length:8},(_,i)=>String(Number(day().slice(0,4))-i))])].sort().reverse();return `<div class="period-picker"><select id="budget-mode" aria-label="预算模式">${opts([['month','月度预算'],['year','年度预算']],budgetMode)}</select>${budgetMode==='year'?`<select id="budget-year" aria-label="预算年份">${opts(years.map(y=>[y,y+'年']),year)}</select>`:`<input id="budget-month" type="month" value="${selectedMonth}" aria-label="预算月份">`}</div>`;}
function budgetsView(){return financePages.budgetView();}
const forecastMoney = amount => amount == null ? '—' : fmt(amount);

let cachedWealth=createForecastCache(prepareWealthProjection);
let displayedWealth;
function refreshWealthPanel(){
 const host=$('#investment-projection');
 if(!host||page!=='investments'||investmentTab!=='projection')return;
 const scope=demo?'demo:'+selectedMonth:'ledger';
 const data=hideMoney?[]:visible();
 const today=day();
 const prepared=hideMoney?null:cachedWealth(data,today,scope);
 if(displayedWealth?.host===host&&displayedWealth.prepared===prepared&&displayedWealth.scope===scope)return;
 mountWealthProjection(host,data,{today,hidden:hideMoney,scope,prepared});
 displayedWealth={host,scope,prepared};
}
const cachedForecast = createForecastCache(balanceForecast);
let displayedForecast;
function currentForecast() {
  return cachedForecast(visible(), day(), demo ? `demo:${selectedMonth}` : 'ledger');
}

function refreshForecastPanel() {
  const panel = $('#forecast-content');
  if (!panel || page !== 'budgets' || budgetTab !== 'forecast') return;
  const result = currentForecast();
  if (result === displayedForecast) return;
  const dateInput = panel.querySelector('input[type="date"]');
  const oldDate = dateInput?.value;
  const oldFocus = document.activeElement;
  const focusSelector = !panel.contains(oldFocus) ? null : oldFocus === dateInput ? 'input[type="date"]' :
    oldFocus?.matches('.fc-plot') ? '.fc-plot' : oldFocus?.matches('summary') ? 'summary' : null;
  const detailsOpen = panel.querySelector('details')?.open;
  panel.innerHTML = forecastView(result);
  const picker = panel.querySelector('input[type="date"]');
  if (oldDate && picker) {
    picker.value = oldDate < picker.min ? picker.min : oldDate > picker.max ? picker.max : oldDate;
    picker.dispatchEvent(new Event('change'));
  }
  if (detailsOpen && panel.querySelector('details')) panel.querySelector('details').open = true;
  if (focusSelector) panel.querySelector(focusSelector)?.focus({preventScroll:true});
}

function watchForecastDate() {
  const check = () => { if (!document.hidden){refreshForecastPanel();scheduleWealthRefresh();} };
  const schedule = () => setTimeout(() => {check();schedule();}, nextShanghaiDayDelay(day(), Date.now()));
  schedule();
  document.addEventListener('visibilitychange', check);
  window.addEventListener('pageshow', check);
}

function forecastView(f = currentForecast()) {
  displayedForecast = f;
  const header = `<div class="page-intro"><div><h2>总账户余额预测</h2></div>
    <button data-budget-tab="budget">调整消费预算</button></div>`;
  if (!f.anchor || !Number.isFinite(f.anchor.balanceCents)) {
    return header + empty('缺少总账户余额', '请先核对账户余额。');
  }
  const points = f.points;
  const end = points.at(-1);
  const today = day();
  const amount = forecastMoney;
  const balances = `<div class="balance-strip">
    <div><span>起点余额 · ${esc(f.anchor.date)}</span><strong>${amount(f.anchor.balanceCents)}</strong></div>
    <div><span>按过去习惯 · 期末余额</span><strong>${amount(end?.currentBalanceCents)}</strong></div>
    <div><span>遵守预算 · 期末余额</span><strong>${amount(end?.budgetBalanceCents)}</strong></div></div>`;
  if (!end || !points.some(p => p.date > today &&
    (Number.isFinite(p.currentBalanceCents) || Number.isFinite(p.budgetBalanceCents)))) {
    return header + balances + empty('暂时无法预测未来余额', '请核对历史账单和预算覆盖。');
  }
  const chartStart = points[0].date;
  const testedMonths = f.backtest?.months;
  const modelDetails = `<details class="section-space"><summary>历史依据与回测</summary>
    <dl class="fc-model-details"><dt>余额起点</dt><dd>${esc(f.anchor.source)}${f.anchor.asOf ? ' · ' + esc(f.anchor.asOf) : ''}</dd><dt>持仓估值</dt><dd>沿用最近估值，未来涨跌按 0 计</dd>
    <dt>支出模型</dt><dd>${esc(f.model)}</dd>
    <dt>历史完整月份</dt><dd>${esc(f.historyMonths?.length ?? 0)} 个月</dd>
    ${testedMonths ? `<dt>按当前核实账本回测</dt><dd>${esc(testedMonths)} 个月</dd>
    <dt>月净消费平均绝对误差</dt><dd>${amount(f.backtest.modelMaeCents)}</dd>
    <dt>基准模型误差</dt><dd>${amount(f.backtest.baselineMaeCents)}</dd>` : '<dt>滚动回测</dt><dd>样本不足</dd>'}
    </dl></details>`;
  const monthLabel = m => {
    const firstDay = m === chartStart.slice(0,7) ? Number(chartStart.slice(8))+1 : 1;
    const endDay = new Date(Date.UTC(Number(m.slice(0,4)),Number(m.slice(5)),0)).getUTCDate();
    const lastDay = m === end.date.slice(0,7) ? Number(end.date.slice(8)) : endDay;
    return firstDay === 1 && lastDay === endDay ? m : `${m} · ${firstDay}–${lastDay}日`;
  };
  const monthlyRows = f.months.map(m => `<tr><th>${esc(monthLabel(m.month))}</th>
    <td class="num">${amount(m.incomeCents)}</td><td class="num">${amount(m.currentSpendCents)}</td>
    <td class="num">${amount(m.budgetSpendCents)}</td><td class="num">${amount(m.currentBalanceCents)}</td>
    <td class="num">${amount(m.budgetBalanceCents)}</td></tr>`).join('');
  return header + balances + `<section class="card forecast-panel">
    <div class="card-heading"><h3>预计余额</h3><span>${esc(chartStart)} — ${esc(end.date)}</span></div>
    ${forecastChart(points, fmt)}${modelDetails}</section>
    <section class="card section-space"><div class="card-heading"><h3>月度明细</h3><span>人民币</span></div>
      <div class="table-wrap forecast-table"><table><thead><tr><th rowspan="2">月份</th>
      <th rowspan="2" class="num">预计收入</th><th colspan="2" class="num">预计支出</th>
      <th colspan="2" class="num">期末余额</th></tr><tr><th class="num">按过去习惯</th>
      <th class="num">遵守预算</th><th class="num">按过去习惯</th><th class="num">遵守预算</th></tr></thead>
      <tbody>${monthlyRows}</tbody></table></div></section>`;
}
function budgetPlanView(summary){const rec=active(visible(),'recurring').filter(r=>!selectedBook||bookOf(r)===selectedBook);return intro('预算计划','',budgetPicker())+fundingUI.budgetView(budgetMode,budgetMode==='year'?selectedMonth.slice(0,4):selectedMonth,selectedBook,summary)+`<section class="card section-space"><div class="card-heading"><h3>周期账单</h3><span>${selectedMonth}</span></div>${rec.map(r=>`<div class="list-line"><div class="grow"><strong>${esc(r.name)}</strong><span class="subtext">${recurringDate(selectedMonth,r.dueDay)}</span></div><strong>${fmt(r.amountCents)}</strong><button class="small" data-edit="${r.id}">编辑</button><button class="small" data-pay="${r.id}">确认已支付</button></div>`).join('')||empty('暂无周期账单','')}</section>`;}
function analyticsView(){const adjusted=basis==='net';const pendingReview=accounting(visible()).pending.filter(t=>t.date>=currentRange().start&&t.date<=currentRange().end&&(!selectedBook||bookOf(t)===selectedBook));const a=analyticsData(analyticalRows(),currentRange(),selectedBook,true),maxMerchant=Math.max(1,...a.merchants.map(m=>m.total)),maxBand=Math.max(1,...a.bands.map(b=>b.count));return intro('消费分析','')+offsetsUI.controls()+`<div class="review-queue-strip"><div><strong>待确认用途 ${pendingReview.length} 笔</strong><span>${fmt(pendingReview.reduce((n,t)=>n+Math.round(t.amountCents*(t.fx||1)),0))}</span></div><button data-action="review-largest">按金额核对 →</button></div><div class="summary-grid"><section class="metric metric-income"><div class="label">总收入</div><div class="value">${fmt(a.summary.income)}</div></section><section class="metric metric-expense"><div class="label">${adjusted?'个人净消费':'净支出'}</div><div class="value">${fmt(a.summary.spend)}</div></section><section class="metric metric-balance"><div class="label">净收支</div><div class="value">${fmt(a.summary.net)}</div></section><section class="metric metric-assets"><div class="label">${adjusted?'未关联退款':'退款'}</div><div class="value">${fmt(a.refund)}</div></section></div><div class="grid equal-col section-space"><section class="card"><div class="card-heading"><h3>消费分类占比</h3></div>${donutChart(a.categories,fmt)}</section>${chartPanel(analyticalRows(),currentRange(),{metric:chartMetric,bookId:selectedBook},'收支趋势',hideMoney)}</div>${incomePanel(a.summary.tx,fmt)}${!selectedBook&&!adjusted?bridgePanel(visible(),currentRange(),fmt):''}<section class="card section-space"><div class="card-heading"><h3>每月消费构成</h3></div>${monthlyComposition(a,fmt)}</section><div class="grid equal-col section-space"><section class="card"><div class="card-heading"><h3>商户支出排行</h3></div>${a.merchants.slice(0,8).map(m=>`<button class="merchant-bar" data-merchant-drill="${esc(m.name)}" style="${categoryStyle(m.category)}"><span>${esc(m.name)}</span><b>${fmt(m.total)}</b><small>${m.count} 笔</small><i style="width:${m.total/maxMerchant*100}%"></i></button>`).join('')||empty('暂无商户记录','')}</section><section class="card"><div class="card-heading"><h3>单笔消费金额分布</h3></div>${a.bands.map(b=>`<div class="amount-band"><span>${b.label}</span><div class="bar"><i style="width:${b.count/maxBand*100}%"></i></div><b>${b.count} 笔</b><small>${fmt(b.total)}</small></div>`).join('')}</section></div><section class="card section-space"><div class="card-heading"><h3>分类预算执行</h3><button class="link small" data-nav="budgets">管理预算</button></div>${a.summary.budgets.length?a.summary.budgets.map(b=>{const used=budgetCategories(b).reduce((n,c)=>n+(a.summary.byCategory[c]||0),0);return `<div class="category-row" style="${categoryStyle(b.category)}"><span>${esc(b.category)}</span><div class="bar ${used>b.amountCents?'over':''}"><i style="width:${Math.min(100,Math.max(0,used/b.amountCents*100))}%"></i></div><span>${fmt(used)} / ${fmt(b.amountCents)}</span></div>`;}).join(''):empty('该范围暂无分类预算','')}</section>`;}
function investmentsView(){return investmentView.view(investmentTab);}
function legacyInvestmentsView(){const s=summarize(visible(),selectedMonth,selectedBook),ps=s.positions.filter(p=>p.status!=='closed'&&(!investmentAccount||p.accountId===investmentAccount)),closed=s.positions.filter(p=>p.status==='closed'&&(!investmentAccount||p.accountId===investmentAccount)),as=new Map(s.accounts.map(a=>[a.id,a.name]));const known=ps.filter(p=>p.costKnown!==false),cost=known.reduce((v,p)=>v+Math.round(p.costCents*(p.fx||1)),0),value=ps.reduce((v,p)=>v+Math.round(p.valueCents*(p.fx||1)),0),pnl=known.reduce((v,p)=>v+Math.round((p.valueCents-p.costCents)*(p.fx||1)),0);return intro('投资持仓','',`<button class="primary" data-action="add-investment">${icon('plus',16)} 添加持仓</button>`)+`<div class="balance-strip"><div><span>已知持仓成本</span><strong>${fmt(cost)}</strong></div><div><span>持仓市值</span><strong>${fmt(value)}</strong></div><div><span>已知浮动盈亏</span><strong class="${pnl>=0?'positive':'negative'}">${fmt(pnl)}</strong></div></div><div class="filters"><select id="investment-account" aria-label="持仓所属账户">${opts([['','全部账户'],...s.accounts.filter(a=>a.type==='investment').map(a=>[a.id,a.name])],investmentAccount)}</select></div>${fundingUI.assetsPanel(false,investmentAccount)}<section class="card">${ps.length?`<div class="table-wrap"><table><thead><tr><th>投资项目</th><th>账户</th><th class="num">成本</th><th class="num">市值</th><th class="num">浮动盈亏</th><th>估值日期</th><th></th></tr></thead><tbody>${ps.map(p=>`<tr><td><strong>${esc(p.name)}</strong><span class="subtext">${esc(p.assetClass||'其他')}${p.symbol?' · '+esc(p.symbol):''}${p.quantity?' · '+p.quantity+'份':''}</span>${p.maturityDate?`<span class="subtext">到期 ${esc(p.maturityDate)}</span>`:''}${p.reportedReturnCents!==undefined?`<span class="subtext">累计收益 ${money(p.reportedReturnCents,p.currency)}</span>`:''}</td><td>${esc(as.get(p.accountId)||'未关联')}</td><td class="num">${p.costKnown===false?'—':money(p.costCents,p.currency)}</td><td class="num">${money(p.valueCents,p.currency)}</td><td class="num ${p.valueCents>=p.costCents?'positive':'negative'}">${p.costKnown===false?'—':money(p.valueCents-p.costCents,p.currency)}</td><td>${esc(p.asOf)}</td><td><button class="link small" data-edit="${p.id}">更新</button></td></tr>`).join('')}</tbody></table></div>`:empty('先建立一个投资账户','再记录股票、基金或其他持仓，避免和现金余额重复计算。',s.accounts.some(a=>a.type==='investment')?'add-investment':'add-account',s.accounts.some(a=>a.type==='investment')?'添加持仓':'添加投资账户')}</section><section class="card section-space"><div class="card-heading"><h3>已结束投资 · 已实现损益</h3></div>${closed.length?closed.map(p=>`<div class="list-line"><div class="grow"><strong>${esc(p.name)}</strong><span class="subtext">${p.realizedDate||'损益日期待补'}</span></div><strong class="${p.realizedPnlCents>=0?'positive':'negative'}">${fmt(Math.round(p.realizedPnlCents*(p.fx||1)))}</strong><button class="link small" data-edit="${esc(p.id)}">编辑</button></div>`).join(''):empty('暂无已结束投资','')}</section>`;}
function reviewView(){const r=accountingRows(visible(),basis),a=analysis(r,selectedMonth,selectedBook),s=summarize(r,selectedMonth,selectedBook);return basisPicker()+pendingNotice()+intro('月度复盘','从已经记录的数据出发，理解变化，讨论下一步。')+`<div class="grid equal-col"><section class="card learning"><div class="card-heading"><h3>这个月的三个观察</h3><span>基于账本计算</span></div><h4>01 · 收入留下了多少？</h4><p>已记录收入 ${fmt(a.income)}，净支出 ${fmt(a.spend)}，结余 ${fmt(a.net)}。${a.income>0?'结余占已记录收入 '+(a.net/a.income*100).toFixed(1)+'%。':'尚无收入记录，暂不计算结余率。'}</p><h4>02 · 什么变化最明显？</h4><p>${a.previousTransactions&&a.transactions?a.changes.slice(0,3).map(c=>`${esc(c.category)}：比上月${c.change>=0?'增加':'减少'} ${fmt(Math.abs(c.change))}`).join('<br>'):'本月或上月缺少记录，暂不把差额解释成真实消费变化。'}</p><h4>03 · 预算与目标需要调整吗？</h4><p>${s.budgets.length?`已设分类预算剩余 ${fmt(s.budgetLeft)}；未设预算分类净支出 ${fmt(s.unbudgeted)}。`:'尚未设置分类预算，可从一个常用分类开始。'} ${s.goals.length?`正在记录 ${s.goals.length} 个目标。`:'也可以先建立一个储蓄目标。'}</p></section><section class="card learning"><div class="card-heading"><h3>和高级 AI 继续讨论</h3><span>你选择何时发送</span></div><p>把汇总材料复制到当前聊天，即可讨论预算安排、消费变化和储蓄计划。材料不含卡号或逐笔商户。</p><textarea class="report-area" id="report" readonly>${esc(analysisText(r,selectedMonth,selectedBook).replace(analysis(r,selectedMonth,selectedBook).basis,accountingBasis(basis)))}</textarea><div class="actions" style="margin-top:14px"><button class="primary" data-action="copy-report">${icon('copy',16)} 复制分析材料</button><button data-action="download-report">下载复盘</button></div><p class="help">复制不会自动发送。此处观察由账本规则计算；尚未接入自动云端模型，不会伪装为 AI 分析。</p></section></div><section class="card section-space learning"><h3>建立一个容易坚持的节奏</h3><p><strong>日常：</strong>补记遗漏的支出，不要求每次消费后立即打开应用。<br><strong>每周：</strong>核对新流水、退款和重复记录，更新需要关注的账户余额。<br><strong>每月：</strong>看结余，解释几项最大的变化，调整下一月预算。预算是计划，可以修改。</p></section>`;}
function recordSummary(record){
 if(record?.deleted)return '<p>此记录已删除</p>';if(!record)return '<p>暂无此记录</p>';
 const data=record.data||{},labels={name:'名称',merchant:'商户 / 说明',date:'交易日期',asOf:'余额 / 估值日期',month:'预算月份',category:'分类',amountCents:'金额',balanceCents:'余额',costCents:'持仓成本',valueCents:'持仓市值',targetCents:'目标金额',savedCents:'已预留',currency:'币种',fx:'人民币汇率',deadline:'目标日期',dueDay:'每月扣款日',note:'备注'};
 return '<dl class="record-comparison">'+Object.entries(labels).filter(([key])=>data[key]!==undefined&&data[key]!=='').map(([key,label])=>'<div><dt>'+label+'</dt><dd>'+esc(key.endsWith('Cents')?money(data[key],data.currency||'CNY'):data[key])+'</dd></div>').join('')+'</dl>';
}
function settingsView(){const conf=pending.find(p=>p.conflict||p.error);return intro('设置与数据',runtime.standalone?'本机独立账本':'自托管账本','')+(!authorized?welcome():'')+`<div class="grid equal-col"><section class="card"><h3>数据与备份</h3><p>${runtime.standalone?'数据保存在运行本机服务的电脑中。':'数据保存在你部署的服务中。'}</p><div class="actions"><button data-action="export-json">下载完整账本</button>${runtime.standalone?'<button data-action="public-backup">创建本地备份</button><button data-action="public-restore">恢复备份</button>':''}</div></section><section class="card"><h3>偏好设置</h3><div class="actions"><button data-action="public-targets">设置投资目标配比</button><button data-action="demo">查看演示</button><a href="/guide.html" target="_blank" rel="noopener">使用指南 ↗</a></div>${!runtime.standalone&&authorized?'<button data-action="devices">管理连接设备</button>':''}</section></div>${conf?`<section class="card section-space"><h3>待处理修改</h3><p>${esc(conf.error||'记录版本冲突')}</p>${recordSummary(conf)}<div class="actions"><button data-action="discard-conflict">放弃本机修改</button>${conf.conflict?'<button data-action="keep-conflict">保留本机版本</button>':''}</div></section>`:''}`;}

const opts=(items,value)=>items.map(x=>{const [v,l]=Array.isArray(x)?x:[x,x];return `<option value="${esc(v)}" ${String(value)===String(v)?'selected':''}>${esc(l)}</option>`;}).join('');
const field=(label,name,value='',type='text',full=false,extra='')=>`<label class="${full?'full':''}">${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
const select=(label,name,items,value='',full=false)=>`<label class="${full?'full':''}">${label}<select name="${name}">${opts(items,value)}</select></label>`;
function modal(title,content,wide=false){const d=$('#dialog');d.className=wide?'wide':'';d.innerHTML=`<div class="dialog-title"><h2>${title}</h2><button class="icon-only" data-action="close" aria-label="关闭">${icon('close')}</button></div>${content}`;if(!d.open)d.showModal();}
function recordForm(kind,id,seed={}){if(kind==='goal')return fundingUI.editGoal(id);if(demo)return toast('演示仅供查看，退出演示后可以编辑');const old=visible().find(r=>r.id===id),d=old?.data||(kind==='account'&&page==='investments'?{type:'investment',...seed}:seed),accounts=active(visible(),'account'),accountOptions=[['','未指定账户'],...accounts.map(a=>[a.id,a.name])];let fields='',note='';const amt=n=>n===undefined?'':(n/100).toFixed(2);const cur=()=>select('币种','currency',['CNY','USD','HKD','EUR','JPY','GBP'],d.currency||'CNY')+field('折算人民币汇率','fx',d.fx||1,'number',false,'min="0.000001" step="any" required');
 if(kind==='transaction'){fields=select('所属账本','bookId',books,d.bookId||selectedBook||'unassigned')+select('收支类型','type',[['expense','支出'],['income','收入'],['refund','退款'],['transfer','内部转账 / 还本金']],d.type||'expense')+field('金额','amount',amt(d.amountCents),'number',false,'min="0.01" step="0.01" required')+field('日期','date',d.date||day(),'date',false,'required')+field('时间（可选）','time',d.occurredAt?.slice(11,16)||'','time')+select('分类','category',[...new Set([...categories,...incomeCategories,d.category].filter(Boolean))],d.category||'餐饮')+select('资金性质','fundNature',natureOptions(d.type||'expense').map(k=>[k,natureLabels[k]]),natureOf({...d,type:d.type||'expense'}))+select('支出范围','expenseScope',[['regular','普通生活'],['oneoff','一次性大额']],expenseScopeOf(d,active(visible(),'transaction')))+select('确认状态','reviewStatus',[['auto','按现有分类'],['pending','待确认'],['confirmed','已确认用途']],d.reviewStatus||'auto')+field('商户 / 说明','merchant',d.merchant||'','text',true,'maxlength="250"')+field('用途（可选）','purpose',d.purpose||'','text',true,'maxlength="250"')+select('支付 / 收款账户','accountId',accountOptions,d.accountId||'')+select('转入账户（仅转账）','toAccountId',accountOptions,d.toAccountId||'')+cur()+select('对应原消费（退款）','refundOf',[['','未关联'],...active(visible(),'transaction').filter(t=>t.type==='expense'&&t.currency===(d.currency||'CNY')).sort((a,b)=>b.date.localeCompare(a.date)).map(t=>[t.id,t.date+' · '+(t.merchant||t.category)+' · '+money(t.amountCents,t.currency)])],d.refundOf||'')+field('备注','note',d.note||'','text',true,'maxlength="1200"');note='自己账户间转账与还本金不计收支；用途不明的对外转账请选择「支出」和「转账」分类。退款请选择原消费分类。账户余额是独立快照，不随此记录自动改变。';}
 if(kind==='account'){fields=select('关联账本','bookId',books,d.bookId||'unassigned')+field('账户名称','name',d.name||'','text',true,'required maxlength="100" placeholder="例如：银行卡 A"')+select('账户类型','type',[['cash','现金 / 支付账户'],['savings','储蓄账户'],['investment','现金＋投资持仓'],['debt','负债账户']],d.type||'cash')+field(d.type==='investment'?(d.cashLabel||'现金余额'):'余额 / 待还本金','balance',amt(d.balanceCents??undefined),'number',false,'min="0" step="0.01" placeholder="暂未提供可留空"')+select('现金可用状态','cashAvailability',[['available','可用于日常周转'],['unverified','可取金额待确认']],d.cashAvailability||(d.type==='investment'&&d.cashLabel!=='余额宝'?'unverified':'available'))+field('已核实可取金额（可选）','available',amt(d.availableCents),'number',false,'min="0" step="0.01"')+field('初始资产（可选）','openingAssets',amt(d.openingAssetsCents),'number',false,'min="0" step="0.01"')+field('初始资产日期（可选）','openingAssetsDate',d.openingAssetsDate||'','date')+cur()+field('快照日期','asOf',d.asOf||day(),'date',true,'required');note='投资账户的余额只填未投资现金，持仓请在「投资 → 添加持仓」添加，避免重复计入资产。';}
 if(kind==='budget'){const period=budgetPeriod(d)||budgetMode,mode=old?period:budgetMode;fields=select('预算范围','bookId',[['','全部账本'],...books],d.bookId??selectedBook)+select('预算模式','period',[['month','月度'],['year','年度']],mode)+field(mode==='year'?'年份':'月份','periodValue',budgetKey(d)||(mode==='year'?selectedMonth.slice(0,4):selectedMonth),mode==='year'?'number':'month',false,mode==='year'?'required min="1900" max="2200"':'required')+field('预算名称（可选）','name',d.name||'')+select('支出分类','category',categories,d.category||'餐饮')+`<fieldset class="full"><legend>合并计算的分类</legend>${categories.map(c=>`<label style="display:inline-flex;align-items:center;gap:5px;margin:6px 12px 6px 0"><input style="width:auto" type="checkbox" name="matchCategories" value="${esc(c)}" ${(d.matchCategories||[d.category||'餐饮']).includes(c)?'checked':''}>${esc(c)}</label>`).join('')}</fieldset>`+select('预算分组','group',[['fixed','固定支出'],['nonmonthly','不定期开销'],['flex','弹性消费']],d.group||'flex')+field('预算金额（人民币）','amount',amt(d.amountCents),'number',false,'required min="0.01" step="0.01"');}
 if(kind==='goal'){fields=field('目标名称','name',d.name||'','text',true,'required maxlength="100" placeholder="例如：第一笔应急金"')+field('目标金额（人民币）','target',amt(d.targetCents),'number',false,'required min="0.01" step="0.01"')+field('已预留金额（人民币）','saved',amt(d.savedCents??0),'number',false,'required min="0" step="0.01"')+field('希望完成日期（可选）','deadline',d.deadline||'','date',true)+field('备注','note',d.note||'','text',true);note='预留代表你已为目标安排的资金，不新增资产、不执行转账。';}
 if(kind==='investment'){const invest=accounts.filter(a=>a.type==='investment');if(!invest.length){toast('请先添加一个投资账户，再记录持仓');return recordForm('account',undefined,{type:'investment'});}fields=field('投资名称','name',d.name||'','text',true,'required maxlength="100"')+select('所属投资账户','accountId',invest.map(a=>[a.id,a.name]),d.accountId||invest[0].id)+select('持仓标签','holdingTag',[['','自动分类'],...holdingTags.map(v=>[v,v])],d.holdingTag||'')+select('资产类别','assetClass',['股票','基金 / ETF','理财','货币基金','债券','黄金','其他'],d.assetClass||'基金 / ETF')+select('资产大类','exposure',[['unknown',assetNames.unknown],...Object.entries(assetNames).filter(([key])=>key!=='unknown')],d.exposure||({'股票':'equity','债券':'bond','黄金':'gold','理财':'wealth','货币基金':'cash'}[d.assetClass])||'unknown')+field('细分类别','subtype',d.subtype||'')+field('持仓成本（含买入费用）','cost',amt(d.costCents??undefined),'number',false,'min="0" step="0.01" placeholder="未知可留空"')+field('当前持仓市值','value',amt(d.valueCents),'number',false,'required min="0" step="0.01"')+cur()+field('估值日期','asOf',d.asOf||day(),'date',true,'required')+field('产品代码（可选）','symbol',d.symbol||'')+field('持有份额（可选）','quantity',d.quantity??'','number',false,'min="0" step="any"')+field('当前份额生效日','quantitySince',d.quantitySince||d.asOf||day(),'date',false,'max="'+day()+'"')+field('到期日期（可选）','maturityDate',d.maturityDate||'','date')+field('累计收益（可选）','reportedReturn',amt(d.reportedReturnCents),'number',false,'step="0.01"')+select('投资状态','status',[['holding','持有中'],['closed','已结束']],d.status||'holding')+field('已实现损益（已结束投资）','realizedPnl',amt(d.realizedPnlCents),'number',false,'step="0.01"')+field('损益日期（可选）','realizedDate',d.realizedDate||'','date');note='';}
 if(kind==='recurring'){fields=select('所属账本','bookId',books,d.bookId||selectedBook||'unassigned')+field('账单名称','name',d.name||'','text',true,'required maxlength="100"')+field('每月扣款日','dueDay',d.dueDay||1,'number',false,'required min="1" max="31" step="1"')+field('金额（人民币）','amount',amt(d.amountCents),'number',false,'required min="0.01" step="0.01"')+select('分类','category',categories,d.category||'订阅')+select('支付账户（可选）','accountId',accountOptions,d.accountId||'');note='只做提醒；点击「确认已支付」后生成一条流水。短月份的31日按月末显示。';}
 if(kind==='assetSnapshot'){const s=summarize(visible()),known=s.accounts.length&&s.accounts.every(a=>a.balanceKnown!==false);fields=field('快照日期','date',d.date||day(),'date',false,'required max="'+day()+'" min="'+LEDGER_START+'"')+field('净资产（人民币）','netWorth',amt(d.netWorthCents??(known?s.netWorth:undefined)),'number',false,'required step="0.01"');}
 const names={assetSnapshot:'净资产快照',transaction:'收支记录',account:'账户',budget:'分类预算',goal:'储蓄目标',investment:'投资持仓',recurring:'周期账单'};
 if(kind==='transaction'){
  const wrap=document.createElement('div');wrap.innerHTML=fields;const compact=document.createElement('div'),advanced=document.createElement('div');
  for(const name of ['type','amount','category','accountId','date','merchant']){const el=wrap.querySelector(`[name="${name}"]`);if(el)compact.append(el.closest('label'));}
  while(wrap.firstChild)advanced.append(wrap.firstChild);
  fields=compact.innerHTML+`<details class="full record-advanced"><summary>更多信息</summary><div class="form-grid">${advanced.innerHTML}</div></details>`;
 }
 modal((id?'编辑':'添加')+names[kind],`<form id="record-form" data-kind="${kind}" data-id="${id||''}" data-version="${old?.version||0}"><div class="form-grid">${fields}</div><div class="error" id="form-error"></div><div class="form-actions">${id?`<button type="button" class="danger" data-delete="${id}">删除</button>`:''}<button type="button" data-action="close">取消</button><button class="primary" type="submit">保存${online?'':'到本机'}</button></div></form>`);
 if(kind==='transaction'){
   const form=$('#record-form');if(!id&&!d.accountId&&lastAccount&&accounts.some(a=>a.id===lastAccount))form.elements.accountId.value=lastAccount;
   if(!id&&!d.bookId&&form.elements.accountId.value){const account=accounts.find(a=>a.id===form.elements.accountId.value);if(account?.bookId)form.elements.bookId.value=account.bookId;}
   adaptTransactionForm(form);
 }
}
function adaptTransactionForm(form){const f=form.elements,type=f.type.value;for(const [name,show] of [['toAccountId',type==='transfer'],['refundOf',type==='refund'],['expenseScope',['expense','refund'].includes(type)]]){f[name].closest('label').hidden=!show;f[name].disabled=!show;}
 if(['transfer','refund'].includes(type))form.querySelector('details').open=true;
 f.fx.closest('label').hidden=f.currency.value==='CNY';
}

async function saveForm(form){const kind=form.dataset.kind,old=visible().find(r=>r.id===form.dataset.id),f=Object.fromEntries(new FormData(form)),d={...(old?.data||{}),...f};for(const n of ['amount','balance','cost','value','target','saved'])if(n in d){if(kind==='investment'&&n==='cost'){d.costKnown=d.cost!=='';d.costCents=d.costKnown?cents(d.cost):null;delete d.cost;continue;}if(kind==='account'&&n==='balance'){d.balanceKnown=d.balance!=='';d.balanceCents=d.balanceKnown?cents(d.balance):null;delete d.balance;continue;}d[n+'Cents']=cents(d[n]);delete d[n];}if('fx'in d)d.fx=d.currency==='CNY'?1:Number(d.fx);if('dueDay'in d)d.dueDay=Number(d.dueDay);if(kind==='investment'){if(f.quantity!==''){d.quantity=Number(f.quantity);if(!d.quantitySince)delete d.quantitySince;}else{delete d.quantity;delete d.quantitySince;}if(f.reportedReturn!=='')d.reportedReturnCents=cents(f.reportedReturn);else delete d.reportedReturnCents;delete d.reportedReturn;}if(kind==='account'){if(f.available!=='')d.availableCents=cents(f.available);else delete d.availableCents;delete d.available;if(f.openingAssets!=='')d.openingAssetsCents=cents(f.openingAssets);else delete d.openingAssetsCents;delete d.openingAssets;}if(kind==='assetSnapshot'){d.netWorthCents=cents(f.netWorth);delete d.netWorth;if(old?.data.date!==d.date||old?.data.netWorthCents!==d.netWorthCents)delete d.asOfAt;}if(kind==='investment'){if(d.status==='closed'){if(f.realizedPnl==='')throw Error('请填写已实现损益');d.realizedPnlCents=cents(f.realizedPnl);}else{delete d.realizedPnlCents;delete d.realizedDate;}delete d.realizedPnl;}if(kind==='account'&&old?.data.asOfAt&&(d.asOf!==old.data.asOf||d.balanceCents!==old.data.balanceCents))delete d.asOfAt;if(kind==='transaction'){if(old&&f.category!==old.data.category){d.categoryReviewedAt=new Date().toISOString();if(f.reviewStatus!=='pending')d.reviewStatus='confirmed';}if(f.time)d.occurredAt=d.date+'T'+f.time+':00+08:00';else delete d.occurredAt;delete d.time;d.source=d.source||'手动记录';if(d.type==='refund'&&d.refundOf){const original=active(visible(),'transaction').find(t=>t.id===d.refundOf&&t.type==='expense');if(!original||original.currency!==d.currency)throw Error('请选择同币种的原消费');d.category=original.category;d.expenseScope=original.expenseScope||'regular';}else delete d.refundOf;if(!['expense','refund'].includes(d.type))delete d.expenseScope;if(d.type!=='transfer')d.toAccountId='';}
 let id=form.dataset.id||undefined;if(kind==='budget'){d.matchCategories=new FormData(form).getAll('matchCategories');if(!d.matchCategories.length)throw Error('至少选择一个消费分类');if(d.period==='year'){d.year=f.periodValue;delete d.month;}else{d.month=f.periodValue;delete d.year;}delete d.periodValue;const dup=active(visible(),'budget').find(b=>budgetPeriod(b)===budgetPeriod(d)&&budgetKey(b)===budgetKey(d)&&b.category===d.category&&(b.bookId||'')===(d.bookId||'')&&b.id!==id);if(dup)throw Error('该期间和分类已有预算，请编辑已有记录');if(!id)id='budget_'+(d.period==='year'?'year_':'')+budgetKey(d)+'_'+(d.bookId||'all')+'_'+categories.indexOf(d.category);if(old&&(budgetPeriod(old.data)!==budgetPeriod(d)||budgetKey(old.data)!==budgetKey(d)||old.data.category!==d.category||(old.data.bookId||'')!==(d.bookId||'')))throw Error('修改期间、账本或分类请新建预算');}
 if(await queue(kind,d,id,false,form.dataset.id?Number(form.dataset.version):undefined)){if(kind==='transaction'&&d.accountId){lastAccount=d.accountId;try{localStorage.setItem('youshu-public-last-account',lastAccount);}catch{}}close();toast('已保存在本机，正在同步');render();await sync(true);}}
function close(){importGeneration++;$('#dialog').close();render();}
function download(name,text,type='application/json'){const a=document.createElement('a'),u=URL.createObjectURL(new Blob([text],{type}));a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),30000);}
function csvCell(v){let s=String(v??'');if(/^[=+@\-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}
function exportCSV(){const allTransactions=active(visible(),'transaction'),tx=transactionList();const lines=[['账本','日期','收支','金额','币种','汇率','商户','分类','备注','交易单号','资金性质','支出范围','确认状态','用途'],...tx.map(t=>[bookName(bookOf(t)),t.date,{expense:'支出',income:'收入',transfer:'转账',refund:'退款'}[t.type],(t.amountCents/100).toFixed(2),t.currency,t.fx,t.merchant,t.category,t.note,t.externalId,natureLabels[natureOf(t)],['expense','refund'].includes(t.type)?(expenseScopeOf(t,allTransactions)==='oneoff'?'一次性大额':'普通生活'):'',reviewReason(t)||'已分类',t.purpose])];download('有数流水_'+selectedMonth+'.csv','\uFEFF'+lines.map(r=>r.map(csvCell).join(',')).join('\r\n'),'text/csv;charset=utf-8');}
function coverageForm(){const r=dateRange('week',day());modal('核对录入进度',`<form id="coverage-form"><div class="form-grid">${field('开始日期','startDate',r.start,'date',false,'required max="'+day()+'"')}${field('已核对到','endDate',day(),'date',false,'required max="'+day()+'"')}<label><input name="wechat" type="checkbox" ${selectedBook!=='alipay'?'checked':''}>微信已补齐</label><label><input name="alipay" type="checkbox" ${selectedBook!=='wechat'?'checked':''}>支付宝已补齐</label></div><div class="error" id="form-error"></div><div class="form-actions"><button type="button" data-action="close">取消</button><button type="submit" class="primary">确认已核对</button></div></form>`);}
function importModal(){if(demo)return toast('退出演示后可以导入你的账单');if(!authorized)return toast('请先连接设备');candidates=[];importGeneration++;modal('把已有账单，整理到一起',`<div class="upload">${icon('import',32)}<h3>选择账单文件${local?'、截图或录屏':''}</h3><p>支持微信 / 支付宝 Excel、CSV 和通用模板。<br>${local?'截图与录屏在这台 Mac 识别，候选结果需要逐条确认。':'选择账单文件后，可先检查分类和重复记录。'}</p><input id="import-file" type="file" accept=".csv,.xlsx,.txt${local?',.png,.jpg,.jpeg,.mov,.mp4,.m4v':''}"><p><button class="link small" data-action="template">下载通用模板</button></p></div>${local?'<label class="help">录屏没有显示年份时，按此年份生成待确认候选：<input id="ocr-year" type="number" value="'+day().slice(0,4)+'" min="2000" max="2100" style="width:95px"></label>':''}<div id="import-work"></div><p class="help">先预览，再选择入账。识别不清或疑似重复的记录默认不勾选。不会因导入流水自动重算账户余额。</p>`,true);}
async function loadImport(file){if(!file)return;const generation=++importGeneration;let nextCandidates;const current=()=>generation===importGeneration&&$('#import-work')&&$('#dialog').open;$('#import-work').innerHTML='<p class="help">正在读取文件，请保持页面打开…</p>';try{const ext=file.name.split('.').pop().toLowerCase();if(['mov','mp4','m4v','png','jpg','jpeg'].includes(ext)){if(!local)throw Error('公开版支持 CSV 和 Excel 账单文件');if(file.size>150*1024*1024)throw Error('文件请控制在150MB以内，视频建议不超过3分钟');$('#import-work').innerHTML='<p class="help">正在本机提取清晰画面与文字，较长录屏可能需要几分钟。原文件不上传至模型服务。</p>';const r=await fetch('/api/local/ocr?ext='+ext,{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file});const result=await r.json();if(!r.ok)throw Error(result.error||'本机识别失败');if(!current())return;nextCandidates=ocrCandidates(result.frames,Number($('#ocr-year')?.value||day().slice(0,4)));if(!nextCandidates.length){$('#import-work').innerHTML=`<p class="notice">提取到了文字，但未找到明确带正负号的账目。请核对以下文字，或改用账单文件。</p><textarea class="report-area" readonly>${esc(result.frames.map(f=>f.lines.map(l=>l.text).join('\n')).join('\n\n'))}</textarea>`;return;}}
 else{if(file.size>12*1024*1024)throw Error('账单文件请控制在12MB以内');let data;if(ext==='xlsx')data=await readXlsxFile(file);else{const buf=await file.arrayBuffer();let text=new TextDecoder('utf-8').decode(buf);if(text.includes('\uFFFD'))text=new TextDecoder('gb18030').decode(buf);data=parseCSV(text);}if(!current())return;nextCandidates=rowsToTransactions(data);}
 if(!current())return;if(nextCandidates.length>1500)throw Error('单次最多导入1500笔，请分批导出账单');candidates=markDuplicates(nextCandidates.map(c=>({...c,bookId:c.bookId||selectedBook||'unassigned'})),active(visible(),'transaction'));renderImport();}catch(e){if(!current())return;$('#import-work').innerHTML=`<p class="error">${esc(e.message)}</p>`;}}
function renderImport(){const selectedAccount=$('#import-account')?.value||'';const selectedImportBook=$('#import-book')?.value||selectedBook||'';const accounts=active(visible(),'account');$('#import-work').innerHTML=`<div class="import-summary">识别到 ${candidates.length} 笔；${candidates.filter(c=>c.issues.length).length} 笔需核对。<br>仅勾选的记录会入账。金额和日期缺失的记录必须先修正。</div><div class="actions" style="margin:15px 0"><label>导入账本：<select id="import-book">${opts([['','保留文件账本'],...books],selectedImportBook)}</select></label><label>这些流水对应账户： <select id="import-account">${opts([['','暂不指定'],...accounts.map(a=>[a.id,a.name])],selectedAccount)}</select></label><button class="small" data-action="select-safe">只勾选无疑问记录</button></div><div class="table-wrap" style="max-height:380px"><table class="import-table"><thead><tr><th>入账</th><th>日期</th><th>类型</th><th>金额</th><th>币种</th><th>人民币汇率</th><th>商户</th><th>分类</th><th>需核对</th></tr></thead><tbody>${candidates.map((c,i)=>`<tr><td><input aria-label="选择第${i+1}笔" type="checkbox" data-candidate="${i}" data-field="selected" ${c.selected?'checked':''}></td><td><input aria-label="日期" type="date" data-candidate="${i}" data-field="date" value="${esc(c.date)}"></td><td><select aria-label="类型" data-candidate="${i}" data-field="type">${opts([['expense','支出'],['income','收入'],['refund','退款'],['transfer','转账']],c.type)}</select></td><td><input aria-label="金额" type="number" min="0.01" step="0.01" value="${(c.amountCents/100).toFixed(2)}" data-candidate="${i}" data-field="amount"></td><td><select aria-label="币种" data-candidate="${i}" data-field="currency">${opts(['CNY','USD','HKD','EUR','JPY','GBP'],c.currency)}</select></td><td><input aria-label="人民币汇率" type="number" min="0.000001" step="any" data-candidate="${i}" data-field="fx" value="${Number.isFinite(c.fx)?c.fx:''}"></td><td><input aria-label="商户" class="merchant" value="${esc(c.merchant)}" data-candidate="${i}" data-field="merchant"></td><td><select aria-label="分类" data-candidate="${i}" data-field="category">${opts([...new Set([...categories,...incomeCategories,c.category])],c.category)}</select></td><td>${esc(c.issues.join('；'))}</td></tr>`).join('')}</tbody></table></div><div class="form-actions"><button data-action="close">取消</button><button class="primary" data-action="commit-import">确认选中记录并入账</button></div>`;}
async function commitImport(button){
 if(importing)return;if(!candidates.some(c=>c.selected))return toast('先勾选需要导入的记录');
 const accountId=$('#import-account').value,importBook=$('#import-book').value||undefined;importing=true;button.disabled=true;
 try{const items=await ledgerLock(async()=>{const items=await prepareImport(candidates,visible(),accountId,importBook);if(items.length){pending.push(...items);await save();}return items;});
 if(!items.length)return toast('这些交易编号已存在，没有新增记录');close();page='transactions';selectedMonth=items[0].data.date.slice(0,7);render();toast(`已保存 ${items.length} 笔，正在同步`);await sync(true);
 }finally{importing=false;button.disabled=false;}
}
async function devicesModal(){if(demo)return toast('演示模式不能连接设备');const r=await api('/api/devices');modal('连接与管理设备',`<p class="help">请核对手机上显示的配对码，仅允许你自己的设备。</p>${r.devices.length?r.devices.map(d=>`<div class="list-line"><div class="grow"><strong>${d.status==='pending'?'待连接设备':'已连接设备'}${r.current===d.id?'（当前）':''}</strong><span class="subtext">${esc(d.name.slice(0,90))}</span>${d.pair_code?`<strong class="pair-code" style="font-size:20px;padding:10px 0">${esc(d.pair_code)}</strong>`:''}</div>${d.status==='pending'?`<button class="primary small" data-approve="${d.id}" data-code="${d.pair_code}">核对并允许</button>`:`<button class="danger small" data-revoke="${d.id}">撤销</button>`}</div>`).join(''):empty('暂无待连接设备','先在手机页面点击「连接这台设备」。')}`);}
function demoRows(){const m=selectedMonth,records=[],make=(kind,id,data)=>records.push({id,kind,data,version:1,deleted:false}),date=d=>m+'-'+String(d).padStart(2,'0');make('fundingPlan','demo-plan',{period:'month',key:m,incomeCents:680000,expenseCents:390000,carryIncome:true,goalAmounts:{}});make('account','a1',{name:'日常支付',type:'cash',balanceCents:368000,currency:'CNY',fx:1,asOf:date(8)});make('account','a2',{name:'储蓄账户',type:'savings',balanceCents:1800000,currency:'CNY',fx:1,asOf:date(8)});make('account','a3',{name:'投资账户',type:'investment',balanceCents:200000,currency:'CNY',fx:1,asOf:date(8)});make('account','a4',{name:'信用卡',type:'debt',balanceCents:128000,currency:'CNY',fx:1,asOf:date(8)});make('investment','i1',{name:'宽基指数基金',accountId:'a3',assetClass:'基金 / ETF',holdingTag:'人民币股指',exposure:'equity',costCents:2000000,valueCents:2180000,currency:'CNY',fx:1,asOf:date(8)});const ts=[['income','生活费','月度生活费',4500,1],['income','兼职','项目兼职',2200,3],['expense','餐饮','午餐',32,1],['expense','订阅','工具订阅',140,1],['expense','交通','地铁出行',18,2],['expense','学习','专业书籍',126,3],['expense','餐饮','与朋友晚餐',186,3],['expense','购物','生活用品',218,4],['expense','健康','健身月卡',199,5],['expense','餐饮','咖啡与简餐',68,6],['expense','购物','通勤背包',389,7],['expense','餐饮','周末聚餐',246,8],['expense','交通','网约车',45,8],['expense','娱乐','电影',58,8]];ts.forEach((t,i)=>make('transaction','t'+i,{type:t[0],category:t[1],merchant:t[2],amountCents:t[3]*100,date:date(t[4]),currency:'CNY',fx:1,accountId:'a1',source:'演示'}));[['餐饮',1800,'flex'],['购物',1000,'flex'],['订阅',200,'fixed'],['学习',500,'nonmonthly']].forEach((b,i)=>make('budget','b'+i,{month:m,category:b[0],amountCents:b[1]*100,group:b[2]}));make('goal','g1',{name:'第一笔应急金',targetCents:2000000,savedCents:1200000,deadline:'2027-06-30'});make('goal','g2',{name:'下一次旅行',targetCents:500000,savedCents:180000,deadline:'2027-02-01'});make('recurring','r1',{name:'工具订阅',category:'订阅',amountCents:14000,dueDay:15,accountId:'a1'});return records;}
document.addEventListener('click',async e=>{const b=e.target.closest('button,[data-category-drill],[data-spend-category]');if(!b)return;try{
 if(b.dataset.action==='mobile-more')return mobileMore();
 if(b.dataset.budgetTab){budgetTab=b.dataset.budgetTab;page='budgets';offsetDrill=false;render();window.scrollTo({top:0});return;}
 if(b.dataset.bookAccount){selectedBook='';selectedAccounts=active(visible(),'account').filter(a=>a.bookId===b.dataset.bookAccount).map(a=>a.id);page='accounts';render();return;}
 if(b.dataset.investmentTab&&['board','projection','holdings'].includes(b.dataset.investmentTab)){investmentTab=b.dataset.investmentTab;render();return;}
 if(b.dataset.accountInvestments){investmentTab='board';investmentAccount=b.dataset.accountInvestments;page='investments';render();return;}
 if(b.dataset.accountTransactions){const a=active(visible(),'account').find(a=>a.id===b.dataset.accountTransactions);selectedBook=a?.bookId||'';transactionAccount=a?.id||'';page='transactions';render();return;}
 if(b.dataset.offsetRecord)return offsetsUI.sourceModal(JSON.parse(b.dataset.offsetRecord),'原始收付款');
 if(b.dataset.basis){basis=b.dataset.basis;offsetDrill=basis==='net';render();return;}
 if(b.dataset.categoryDrill||b.dataset.spendCategory){
 const range=page==='budgets'?dateRange('month',selectedMonth+'-01'):currentRange();
 rangeStart=b.dataset.from||range.start;rangeEnd=b.dataset.until||range.end;rangeMode='custom';
 filterCategory=b.dataset.categoryDrill||b.dataset.spendCategory;filterType='expense';sortOrder='amount';search='';transactionAccount='';selectedBook='';offsetDrill=false;page='transactions';render();window.scrollTo({top:0});return;
 }
 if(b.dataset.merchantDrill){sortOrder='amount';offsetDrill=page==='analytics'&&!!offsetsUI.viewRows();search=b.dataset.merchantDrill;filterCategory='';filterType=basis==='net'?'':'expense';transactionAccount='';page='transactions';render();return;}
 if(b.dataset.monthDrill){offsetDrill=page==='analytics'&&!!offsetsUI.viewRows();const r=monthlyDrillRange(b.dataset.monthDrill,currentRange()),cats=b.dataset.drillCategories?JSON.parse(b.dataset.drillCategories):[];rangeMode=r.mode;rangeStart=r.start;rangeEnd=r.end;rangeAnchor=b.dataset.monthDrill+'-01';selectedMonth=b.dataset.monthDrill;filterCategory=cats.length===1?cats[0]:cats.length?'__group__':'';filterCategoryGroup=cats;search='';filterType=basis==='net'?'':'expense';filterNature='';reviewOnly=false;sortOrder='amount';transactionAccount='';page='transactions';render();window.scrollTo({top:0});return;}
 if(b.dataset.nav){if(b.closest('#dialog'))close();offsetDrill=false;transactionAccount='';reviewOnly=false;page=b.dataset.nav==='accounts'?'home':b.dataset.nav;selectedBook='';search='';filterCategory='';filterType='';render();window.scrollTo({top:0});return;}
 if(b.dataset.edit){const r=visible().find(r=>r.id===b.dataset.edit);return recordForm(r.kind,r.id);}
 if(b.dataset.delete){const r=visible().find(r=>r.id===b.dataset.delete);if(confirm('删除这条记录？修改历史会保留在恢复备份中。')){await queue(r.kind,r.data,r.id,true);close();await sync();}return;}
 if(b.dataset.pay){if(demo)return toast('演示模式不会入账');const r=active(visible(),'recurring').find(r=>r.id===b.dataset.pay),id='recurring_'+r.id+'_'+selectedMonth;if(!confirm('确认这笔账单已实际支付？请先检查是否已经从账单文件导入，以免重复。'))return;await queue('transaction',{bookId:r.bookId||'unassigned',type:'expense',date:recurringDate(selectedMonth,r.dueDay),amountCents:r.amountCents,currency:'CNY',fx:1,category:r.category,merchant:r.name,accountId:r.accountId||'',source:'周期账单',note:''},id);await sync();return;}
 if(b.dataset.approve){const r=await api('/api/device/approve',{id:b.dataset.approve,code:b.dataset.code});toast(r.approved?'已允许，请在手机检查连接':'配对码已过期');return devicesModal();}
 if(b.dataset.revoke){if(confirm('撤销此设备的云端访问权限？已下载在该设备的离线副本不会被远程擦除。')){await api('/api/device/revoke',{id:b.dataset.revoke});return devicesModal();}return;}
 const action=b.dataset.action;if(!action)return;
 if(action.startsWith('add-'))return recordForm(action.slice(4));
 if(action==='apply-range'){const start=$('#range-start').value,end=$('#range-end').value;dateRange('custom',rangeAnchor,start,end);rangeStart=start;rangeEnd=end;render();return;}
 if(action==='review-largest'){offsetDrill=false;page='transactions';reviewOnly=true;sortOrder='amount';filterType='';filterCategory='';filterNature='';search='';render();return;}
 if(action==='all-accounts'){selectedAccounts=[];render();return;}
 if(action==='confirm-coverage')return coverageForm();
 if(action==='close')return close();
 if(action==='sync')return sync();
 if(action==='hide'){hideMoney=!hideMoney;render();return;}
 if(action==='demo'){demo=true;page='budgets';render();return;}
 if(action==='exit-demo'){demo=false;render();await sync(true);return;}
 if(action==='import')return importModal();
 if(action==='pair'){const r=await api('/api/device/start',{});pairCode=r.code;render();return;}
 if(action==='devices')return devicesModal();
 if(action==='select-safe'){candidates.forEach(c=>c.selected=!c.issues.length);renderImport();return;}
 if(action==='commit-import')return await commitImport(b);
 if(action==='template')return download('有数导入模板.csv','\uFEFF日期,收支,金额,商户,分类,备注,交易单号\n'+day()+',支出,28.00,午餐,餐饮,示例请替换,\n','text/csv;charset=utf-8');
 if(action==='export-csv')return exportCSV();
 if(action==='public-setup')return publicSetup();
 if(action==='public-targets')return publicTargets();
 if(action==='public-backup'){await sync(true);if(pending.length)return toast('请先处理未保存修改');await api('/api/local/backup',{});return toast('已创建本地备份');}
 if(action==='public-restore')return publicRestore();
 if(action==='export-json'){if(demo)return toast('演示不导出正式账本');const snap=await api('/api/export');return download('有数完整账本_'+day()+'.json',JSON.stringify({...snap,localPendingOperations:pending},null,2));}
 if(action==='copy-report'){await navigator.clipboard.writeText(analysisText(visible(),selectedMonth,selectedBook));return toast('已复制，可粘贴到聊天继续分析');}
 if(action==='download-report')return download('有数月度复盘_'+selectedMonth+'.txt',analysisText(visible(),selectedMonth,selectedBook),'text/plain;charset=utf-8');
 if(action==='backup'){b.disabled=true;b.textContent='正在备份…';try{await sync(true);if(pending.length)return toast('还有未同步修改，请先完成同步或处理冲突，再备份');const result=await api('/api/local/backup',{});if(result.busy)return toast('已有备份正在执行，请稍后查看结果');await sync(true);if(result.localVerified&&result.icloudCopyVerified)toast('本地与 iCloud 目录副本已校验');else toast('备份尚未全部完成，请查看存储状态');}finally{b.disabled=false;b.textContent='立即备份三处数据';}return;}
 if(action==='discard-conflict'){const op=pending.find(p=>p.conflict||p.error);if(!op)return;const related=pending.filter(p=>p.id===op.id);if(confirm(`放弃该记录的 ${related.length} 笔本机修改，使用云端版本？`)){await ledgerLock(async()=>{pending=pending.filter(p=>p.id!==op.id);await save();});await sync();}return;}
 if(action==='keep-conflict'){await ledgerLock(async()=>{const op=pending.find(p=>p.conflict);if(!op)return;const related=pending.filter(p=>p.id===op.id),last=related.at(-1);const next={...last,baseVersion:op.remote?.version||0,opId:crypto.randomUUID()};delete next.conflict;delete next.remote;delete next.error;pending=pending.filter(p=>p.id!==op.id);pending.unshift(next);await save();});return sync();}
 if(action==='logout'){if(!confirm(pending.length?'仍有未同步修改，退出将清除本机副本。确定继续？':'退出并清除这个浏览器的财务缓存？'))return;await ledgerLock(async()=>{await api('/api/logout',{});clearPortfolioBoardState();clearWealthProjectionDrafts();cachedWealth=createForecastCache(prepareWealthProjection);displayedWealth=null;rows=[];pending=[];runtime={};authorized=false;await save();});render();return;}
 }catch(err){toast(err.message);}});
document.addEventListener('submit',async e=>{if(e.target.id==='coverage-form'){e.preventDefault();const f=Object.fromEntries(new FormData(e.target)),b=e.target.querySelector('button[type=submit]');b.disabled=true;try{dateRange('custom',day(),f.startDate,f.endDate);if(f.endDate>day())throw Error('不能确认未来日期');const chosen=['wechat','alipay'].filter(id=>f[id]);if(!chosen.length)throw Error('请选择已核对的账户');for(const bookId of chosen){const id='checkin_'+bookId+'_'+f.startDate+'_'+f.endDate;await queue('importBatch',{bookId,startDate:f.startDate,endDate:f.endDate,transactionCount:active(visible(),'transaction').filter(t=>t.bookId===bookId&&t.date>=f.startDate&&t.date<=f.endDate).length,source:'手动核对',confirmedAt:new Date().toISOString(),partialDates:[]},id);}close();await sync(true);toast('已更新录入进度');}catch(err){$('#form-error').textContent=err.message;}finally{b.disabled=false;}return;}if(e.target.id!=='record-form')return;e.preventDefault();const b=e.target.querySelector('button[type=submit]');b.disabled=true;try{await saveForm(e.target);}catch(err){$('#form-error').textContent=err.message;}finally{b.disabled=false;}});
function transactionResults(list){return txTable(list,transactionLimit,sortOrder)+(list.length>transactionLimit?`<div class="actions"><button data-action="more-transactions">继续显示 ${Math.min(100,list.length-transactionLimit)} 笔</button></div>`:'');}
function updateSearch(){clearTimeout(searchTimer);if(searchComposing||page!=='transactions')return;const input=$('#search');if(!input)return;search=input.value;const list=transactionList();$('#transaction-summary').innerHTML=txMetrics(list);$('#transaction-results').innerHTML=transactionResults(list);}
document.addEventListener('compositionstart',e=>{if(e.target.id==='search'){searchComposing=true;clearTimeout(searchTimer);}});
document.addEventListener('compositionend',e=>{if(e.target.id==='search'){searchComposing=false;transactionLimit=100;updateSearch();}});
document.addEventListener('input',e=>{if(e.target.id==='search'){search=e.target.value;transactionLimit=100;clearTimeout(searchTimer);if(!searchComposing&&!e.isComposing)searchTimer=setTimeout(updateSearch,100);}});
document.addEventListener('click',e=>{if(e.target.closest('[data-action="more-transactions"]')){transactionLimit+=100;updateSearch();}});
document.addEventListener('change',async e=>{const t=e.target;
 if(t.name==='accountId'&&t.form?.dataset.kind==='transaction'){const account=active(visible(),'account').find(a=>a.id===t.value);if(account?.bookId)t.form.elements.bookId.value=account.bookId;return;}
 if(t.id==='spend-scope'){spendScope=t.value;render();return;}
 if(t.id==='filter-nature'){filterNature=t.value;render();return;}
 if(t.id==='review-filter'){reviewOnly=t.value==='pending';if(reviewOnly)sortOrder='amount';render();return;}
 if(t.id==='sort-order'){sortOrder=t.value;render();return;}
 if(t.name==='type'&&t.form?.dataset.kind==='transaction'){const f=t.form.elements;f.fundNature.innerHTML=opts(natureOptions(t.value).map(k=>[k,natureLabels[k]]),natureOf({type:t.value,category:f.category.value}));f.refundOf.disabled=t.value!=='refund';f.expenseScope.disabled=!['expense','refund'].includes(t.value);adaptTransactionForm(t.form);return;}
 if(t.id==='filter-category'){filterCategory=t.value;render();return;}
 if(t.id==='budget-mode'){budgetMode=t.value;render();return;}
 if(t.id==='budget-month-number'){selectedMonth=selectedMonth.slice(0,4)+'-'+t.value;render();return;}
 if(t.id==='budget-year'){selectedMonth=t.value+'-'+selectedMonth.slice(5);render();return;}
 if(t.id==='budget-month'){if(/^\d{4}-\d{2}$/.test(t.value)){selectedMonth=t.value;render();}return;}
 if(t.name==='quantity'&&t.form?.dataset.kind==='investment'){
  const form=t.form, prior=visible().find(r=>r.id===form.dataset.id)?.data;
  if(prior&&Number(t.value)!==prior.quantity)form.elements.quantitySince.value=day();
  return;
 }
 if(t.name==='period'&&t.form?.dataset.kind==='budget'){const input=t.form.elements.periodValue,year=t.value==='year';input.type=year?'number':'month';input.value=year?selectedMonth.slice(0,4):selectedMonth;input.parentElement.firstChild.textContent=year?'年份':'月份';if(year){input.min='1900';input.max='2200';}else{input.removeAttribute('min');input.removeAttribute('max');}return;}
 if(t.matches('[data-chart-metric]')){chartMetric=t.value;render();return;}
 if(t.dataset.accountScope){
  const all=active(visible(),'account').map(a=>a.id),prior=selectedAccounts.length?selectedAccounts:all;
  const next=t.checked?[...new Set([...prior,t.dataset.accountScope])]:prior.filter(id=>id!==t.dataset.accountScope);
  if(!next.length){t.checked=true;return;}
  selectedAccounts=next.length===all.length?[]:next;render();return;
 }
 if(['range-start','range-end'].includes(t.id))return;
 if(t.id.startsWith('range-')){try{
 const before={rangeMode,rangeAnchor,rangeStart,rangeEnd};
 if(t.id==='range-mode'){const r=currentRange();rangeStart=r.start;rangeEnd=r.end;rangeMode=t.value;}
 if(t.id==='range-year')rangeAnchor=t.value+'-'+rangeAnchor.slice(5,7)+'-01';
 if(t.id==='range-month')rangeAnchor=rangeAnchor.slice(0,4)+'-'+t.value+'-01';
 if(t.id==='range-anchor')rangeAnchor=t.value;
 if(t.id==='range-start')rangeStart=t.value;
 if(t.id==='range-end')rangeEnd=t.value;
 try{currentRange();}catch(e){({rangeMode,rangeAnchor,rangeStart,rangeEnd}=before);throw e;}
 selectedMonth=rangeAnchor.slice(0,7);render();}catch(e){toast(e.message);}return;}
 if(t.id==='book-scope'){selectedBook=t.value;transactionAccount='';search='';filterType='';filterCategory='';render();}if(t.id==='import-book'){if(t.value)candidates=candidates.map(c=>({...c,bookId:t.value,issues:c.issues.filter(i=>i!=='疑似重复，请核对')}));candidates=markDuplicates(candidates,active(visible(),'transaction'));renderImport();}if(t.id==='month'){if(/^\d{4}-(0[1-9]|1[0-2])$/.test(t.value)){selectedMonth=t.value;render();}}if(t.id==='investment-account'){investmentAccount=t.value;render();}if(t.id==='filter-type'){filterType=t.value;render();}if(t.id==='search'){updateSearch();}if(t.name==='currency'){const fx=t.form?.elements.fx;if(fx)fx.value=t.value==='CNY'?'1':'';if(t.form?.dataset.kind==='transaction')adaptTransactionForm(t.form);}if(t.id==='import-file')await loadImport(t.files[0]);if(t.dataset.candidate!==undefined){const c=candidates[Number(t.dataset.candidate)],k=t.dataset.field;try{if(k==='selected')c.selected=t.checked;else if(k==='amount')c.amountCents=cents(t.value);else if(k==='fx')c.fx=Number(t.value);else if(k==='currency'){c.currency=t.value;c.fx=t.value==='CNY'?1:NaN;const fx=t.closest('tr').querySelector('[data-field=fx]');fx.value=t.value==='CNY'?'1':'';}else c[k]=t.value;}catch(err){if(k==='amount')c.amountCents=NaN;c.selected=false;t.closest('tr').querySelector('[data-field=selected]').checked=false;toast(err.message);}}});
window.addEventListener('online',()=>sync(true));window.addEventListener('offline',()=>{online=false;renderHeader();});
window.addEventListener('beforeunload',e=>{if(pending.length){e.preventDefault();e.returnValue='';}});
function onboardingView(){return `<section class="card welcome"><img src="/icon.svg" alt="有数"><h2>建立你的第一本账</h2><p>设置一个账户和月度预算，开始记录收支。</p><div class="actions"><button class="primary" data-action="public-setup">开始设置</button><button data-action="demo">先看看演示</button><a href="/guide.html" target="_blank" rel="noopener">使用指南 ↗</a></div></section>`;}
function publicSetup(){
 modal('首次设置',`<form id="setup-form"><div class="form-grid"><label>账户名称<input name="name" required maxlength="60" placeholder="例如：日常账户"></label><label>支付渠道<select name="bookId">${books.filter(([id])=>id!=='securities').map(([id,name])=>`<option value="${id}">${name}</option>`).join('')}</select></label><label>当前余额（元）<input name="balance" required type="number" min="0" step=".01"></label><label>余额日期<input name="asOf" required type="date" value="${day()}" max="${day()}" min="1900-01-01"></label><label>每月预计收入（元）<input name="income" required type="number" min="0" step=".01"></label><label>每月支出预算（元）<input name="expense" required type="number" min="0" step=".01"></label></div><p id="setup-error" role="alert"></p><div class="form-actions"><button type="submit" class="primary">建立账本</button></div></form>`);
 const f=$('#setup-form');f.onsubmit=async e=>{e.preventDefault();const button=f.querySelector('button');button.disabled=true;try{const v=Object.fromEntries(new FormData(f));await saveFunding([{id:'account_'+v.bookId,kind:'account',data:{name:v.name.trim(),bookId:v.bookId,type:'cash',balanceCents:cents(v.balance),currency:'CNY',fx:1,asOf:v.asOf}},{id:'income_plan_'+month(),kind:'fundingPlan',data:{period:'month',key:month(),incomeCents:cents(v.income),expenseCents:cents(v.expense),carryIncome:true,goalAmounts:{}}}]);close();render();}catch(err){$('#setup-error').textContent=err.message;}finally{button.disabled=false;}};
}
function publicTargets(){
 if(demo)return toast('退出演示后可以设置你的投资目标');
 const old=visible().find(r=>r.id==='public_preferences'&&!r.deleted),items=old?.data.targets||[];
 const line=t=>`<div class="target-edit-row form-grid"><label>标的名称<input name="target-name" required maxlength="60" value="${esc(t.name||'')}"></label><label>行情代码<input name="target-symbol" required maxlength="16" placeholder="如：510300.SS" value="${esc(t.symbol||'')}"></label><label>占比（%）<input name="target-weight" required type="number" min="0" max="100" step=".01" value="${t.weight??''}"></label><label>类型<select name="target-tag">${holdingTags.map(tag=>`<option ${tag===t.tag?'selected':''}>${tag}</option>`).join('')}</select></label><button type="button" class="remove-target">移除</button></div>`;
 modal('投资目标配比',`<form id="targets-form"><div id="target-edit-list">${items.map(line).join('')}</div><button type="button" id="add-target">添加目标</button><p id="targets-error" role="alert"></p><div class="form-actions"><button type="submit" class="primary">保存配比</button></div></form>`,true);
 $('#add-target').onclick=()=>$('#target-edit-list').insertAdjacentHTML('beforeend',line({}));
 $('#targets-form').onclick=e=>{if(e.target.matches('.remove-target'))e.target.closest('.target-edit-row').remove();};
 $('#targets-form').onsubmit=async e=>{e.preventDefault();const button=e.target.querySelector('[type=submit]');button.disabled=true;try{const targets=[...document.querySelectorAll('.target-edit-row')].map(row=>({name:row.querySelector('[name=target-name]').value.trim(),symbol:row.querySelector('[name=target-symbol]').value.trim().toUpperCase(),weight:Number(row.querySelector('[name=target-weight]').value),tag:row.querySelector('[name=target-tag]').value}));await saveFunding([{id:'public_preferences',kind:'preferences',version:old?.version||0,data:{targets}}]);close();render();}catch(err){$('#targets-error').textContent=err.message;}finally{button.disabled=false;}};
}
function publicRestore(){
 if(pending.length)return toast('请先处理未保存修改');
 if(rows.length)return toast('恢复需要空账本；请按使用指南启用新的数据目录');
 modal('恢复完整账本',`<form id="restore-form"><label>选择有数 JSON 备份<input name="backup" type="file" required accept=".json,application/json"></label><p id="restore-error" role="alert"></p><div class="form-actions"><button class="primary" type="submit">恢复到空账本</button></div></form>`);
 $('#restore-form').onsubmit=async e=>{e.preventDefault();const button=e.target.querySelector('button');button.disabled=true;try{const f=e.target.elements.backup.files[0];if(f.size>12000000)throw Error('备份文件超过12MB');await api('/api/restore',JSON.parse(await f.text()));syncCursor=null;await sync(true);close();render();toast('账本已恢复');}catch(err){$('#restore-error').textContent=err.message;}finally{button.disabled=false;}};
}

async function init(){try{watchForecastDate();db=await openDB();const cached=await get('ledger');if(cached)hydrate(cached);if(!navigator.locks)throw Error('请更新浏览器以安全保存账本');ledgerLock=createLedgerLock({locks:navigator.locks,read:()=>get('ledger'),hydrate});render();await sync(true);if('serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});setInterval(()=>{if(document.visibilityState==='visible'&&document.hasFocus()&&!$('#dialog').open)sync(true);},60000);}catch(e){$('#main').innerHTML='<section class="card"><h2>浏览器暂时不能保存账本</h2><p>请使用最新版 Safari 或 Chrome 的正常浏览模式，并允许本地存储，然后刷新。</p></section>';}}
init();
for(const signal of ['pointerover','focusin','pointerout','focusout']){
 document.addEventListener(signal,event=>{
  const item=event.target.closest('[data-wedge]');if(!item)return;
  const pair=item.closest('.asset-pie-pair');if(!pair)return;
  const on=signal==='pointerover'||signal==='focusin';for(const peer of pair.querySelectorAll('[data-wedge]'))if(peer.dataset.wedge===item.dataset.wedge)peer.classList.toggle('wedge-focus',on);
 });
}
document.addEventListener('keydown',event=>{
 const node=event.target.closest('circle[data-category-drill],path[data-invest-path]');if(!node||!['Enter',' '].includes(event.key))return;
 event.preventDefault();node.dispatchEvent(new MouseEvent('click',{bubbles:true}));
});

document.addEventListener('click',e=>{const b=e.target.closest('[data-distribution]');if(b){distributionMode=b.dataset.distribution;render();}});
document.addEventListener('pointerover',e=>{const b=e.target.closest('[data-band]');document.querySelectorAll('[data-band]').forEach(n=>n.classList.toggle('is-highlighted',!!b&&n.dataset.band===b.dataset.band));});
