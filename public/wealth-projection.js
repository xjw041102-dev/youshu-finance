import {active, base, bookOf, day} from './domain.js';
import {accounting} from './accounting.js';
import {anchorBalance} from './balance-forecast.js';
import {natureOf} from './planning.js';
import {wealthModelHistory,simulateWealth,projectionBudgetPlan} from './wealth-model.js';

const drafts = new Map();
const fields = [
  ['opening','起始净资产（元）',-1e11,1e11],
  ['income','月收入（元）',0,1e9],
  ['spending','月支出（元）',0,1e9],
  ['annualReturn','新增投资假设年收益率（%）',-99,100],
  ['incomeGrowth','收入年增幅（%）',-99,100],
  ['spendGrowth','支出年增幅（%）',-99,100]
];
const fmt = n => new Intl.NumberFormat('zh-CN',{maximumFractionDigits:0}).format(n);
const money = n => !Number.isFinite(n)?'—':(Math.round(Math.abs(n))&&n<0?'−':'')+'¥'+fmt(Math.abs(n));
const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const moveMonth = (m,n) => new Date(Date.UTC(Number(m.slice(0,4)),Number(m.slice(5,7))-1+n,1)).toISOString().slice(0,7);

function monthCovered(month, books, batches){
  if(!books.length)return false;
  const count=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),0)).getUTCDate();
  return books.every(book=>{
    const imports=batches.filter(b=>b.bookId===book&&b.endDate>=month+'-01'&&b.startDate<=month+'-'+count);
    for(let d=1;d<=count;d++){
      const date=month+'-'+String(d).padStart(2,'0');
      if(!imports.some(b=>b.startDate<=date&&date<=b.endDate&&!(b.partialDates||[]).includes(date)))return false;
    }
    return true;
  });
}
const qualifyingIncome=t=>t.type==='income'&&['earned_income','living_allowance'].includes(natureOf(t));

export function wealthBaseline(rows,{today=day(),netWorthYuan,netWorthLabel,derived=accounting(rows)}={}){
  const month=today.slice(0,7), first=moveMonth(month,-6);
  const raw=active(rows,'transaction');
  const batches=active(rows,'importBatch').filter(b=>b.endDate>=first+'-01'&&b.startDate<month+'-01');
  const books=[...new Set([...batches.map(b=>b.bookId),...raw.filter(t=>
    t.date>=first+'-01'&&t.date<month+'-01'&&(qualifyingIncome(t)||['expense','refund'].includes(t.type))
  ).map(bookOf)])];
  const months=Array.from({length:6},(_,i)=>moveMonth(month,i-6)).filter(m=>monthCovered(m,books,batches));
  const tx=active(derived.rows,'transaction').filter(t=>months.includes(t.date.slice(0,7)));
  const observedIncome=tx.filter(qualifyingIncome).reduce((sum,t)=>sum+base(t),0);
  const observedSpend=tx.reduce((sum,t)=>sum+(t.type==='expense'?base(t):t.type==='refund'?-base(t):0),0);
  const average=cents=>Math.round(cents/months.length)/100;
  const historical=months.length>=3;
  const accounts=active(rows,'account'),holdings=active(rows,'investment').filter(p=>p.status!=='closed');
  let opening=null,openingLabel='';
  if(Number.isFinite(netWorthYuan)){
    opening=netWorthYuan;openingLabel=netWorthLabel||'按当前账户估值';
  }else{
    const anchor=anchorBalance(rows,today);
    if(anchor){
      let balance=anchor.balanceCents;
      for(const t of raw){
        if(t.date<=anchor.date||t.date>today)continue;
        if(t.type==='expense')balance-=base(t);
        if(t.type==='income'||t.type==='refund')balance+=base(t);
      }
      opening=balance/100;
      openingLabel=anchor.date+' '+anchor.source+(anchor.date<today?'，按其后已登记收支推算':'');
    }else if(accounts.length&&accounts.every(a=>a.balanceKnown!==false&&Number.isSafeInteger(a.balanceCents)&&(!a.asOf||a.asOf<=today))
      &&holdings.every(p=>Number.isSafeInteger(p.valueCents)&&(!p.asOf||p.asOf<=today)&&accounts.some(a=>a.id===p.accountId))){
      const balances=accounts.reduce((n,a)=>n+Math.round(a.balanceCents*(a.fx||1))*(a.type==='debt'?-1:1),0);
      const invested=holdings.reduce((n,p)=>n+Math.round(p.valueCents*(p.fx||1)),0);
      const marks=[...accounts,...holdings].map(a=>a.asOf).filter(Boolean).sort();
      opening=(balances+invested)/100;
      openingLabel='按各账户登记日期分别估值'+(marks.length?'（'+marks[0]+' 至 '+marks.at(-1)+'）':'');
    }
  }
  const pending=derived.pending.filter(t=>months.includes(String(t.date||'').slice(0,7))).length;
  return {months,historical,pending,openingLabel,values:{opening,
    income:historical?average(observedIncome):null,spending:historical?average(Math.max(0,observedSpend)):null,
    annualReturn:5,incomeGrowth:0,spendGrowth:0}};
}

export function projectWealth(values, startMonth=day().slice(0,7),history,plan){
  return simulateWealth(values,startMonth,history,plan);
}

const horizons=new Map();
const fractionPath=(points,key,x,y)=>points.map((point,i)=>(i?'L':'M')+x(i).toFixed(2)+' '+y(point[key]).toFixed(2)).join(' ');

const plotLeft=69,plotWidth=515,plotTop=16,plotHeight=146;
const chartX=(index,horizon)=>plotLeft+index/horizon*plotWidth;
const chartY=(value,top,extent)=>plotTop+(top-value)/extent*plotHeight;
function chart(points,range,variable){
  const horizon=range==='year'?12:120, visible=points.slice(0,horizon+1);
  const tracked=['current','improved','invested',...(variable?['low','high']:[])];
  const amounts=visible.flatMap(p=>tracked.map(k=>p[k])).filter(Number.isFinite);
  const high=Math.max(...amounts),lowAmount=Math.min(...amounts);
  const padding=high>lowAmount?(high-lowAmount)*.05:Math.max(1,Math.abs(high)*.01);
  const top=high+padding,min=lowAmount-padding,extent=top-min;
  const x=i=>chartX(i,horizon), y=v=>chartY(v,top,extent);
  const unit=extent>=1e8?1e8:extent>=1e4?1e4:1;
  const title=unit===1e8?'亿元':unit===1e4?'万元':'元';
  const tick=v=>new Intl.NumberFormat('zh-CN',{maximumFractionDigits:extent/unit<5?2:1}).format(v/unit);
  const ys=[top,(top+min)/2,min];
  if(top>0&&min<0&&ys.every(v=>Math.abs(v)/extent>.1))ys.push(0);
  const axis=ys.map(v=>'<line x1="69" x2="584" y1="'+y(v)+'" y2="'+y(v)+'" class="'+(v===0?'wp-zero':'wp-grid')+'"/><text x="62" y="'+(y(v)+4)+'" text-anchor="end">'+tick(v)+'</text>').join('');
  const path=key=>fractionPath(visible.filter(p=>Number.isFinite(p[key])),key,x,y);
  const low=variable?visible.map((_,i)=>[x(horizon-i),y(visible[horizon-i].low)]).map(([px,py])=>'L'+px.toFixed(2)+' '+py.toFixed(2)).join(' '):'';
  const band=variable?'<path class="wp-band" d="'+path('high')+' '+low+' Z"/>':'';
  const months=[0,horizon/2,horizon].map((i,k)=>'<text x="'+x(i)+'" y="185" text-anchor="'+['start','middle','end'][k]+'">'+(i===0?'现在':horizon===12?visible[i].month:('第 '+i/12+' 年'))+'</text>').join('');
  const controls='<div class="section-tabs wp-ranges" role="group" aria-label="预测图时间范围">'+[['ten','十年'],['year','未来十二个月']].map(([key,label])=>'<button type="button" data-wp-range="'+key+'" aria-pressed="'+(range===key)+'">'+label+'</button>').join('')+'</div>';
  return '<figure class="wp-chart"><div class="wp-charthead"><h3>净资产走势 <small>（'+title+'）</small></h3>'+controls+'</div><figcaption><span><i class="wp-dot wp-main"></i>当前习惯'+(variable?' · 代表情景':'')+'</span><span><i class="wp-dot wp-alt"></i>按支出预算</span><span><i class="wp-dot wp-inv"></i>按预算支出并投资</span>'+
    (variable?'<span><i class="wp-swatch"></i>当前习惯模拟区间（10%–90%分位）</span>':'')+'</figcaption>'+
    '<svg viewBox="0 0 600 194" tabindex="0" role="slider" aria-readonly="true" aria-valuemin="0" aria-valuemax="'+horizon+'" data-top="'+top+'" data-extent="'+extent+'" aria-label="'+(horizon===12?'未来十二个月':'未来十年')+'净资产'+(variable?'，三种情景及当前习惯的模拟区间':'')+'">'+band+axis+
    '<path class="wp-base-line" d="'+path('current')+'"/><path class="wp-cut-line" d="'+path('improved')+'"/>'+'<path class="wp-invest-line" d="'+path('invested')+'"/>'+months+
    '<g class="wp-cursor" aria-hidden="true"><line x1="0" x2="0" y1="16" y2="162"/><circle class="wp-marker-main" r="3.6"/><circle class="wp-marker-alt" r="2.9"/><circle class="wp-marker-invest" r="2.2"/></g></svg>'+
    '<div class="wp-readout"><time></time><span>当前习惯 <b></b></span><span>按支出预算 <b></b></span><span>按预算支出并投资 <b></b></span></div></figure>';
}

const cell=n=>'<td class="'+(n<-.005?'wp-negative':'')+'">'+money(n)+'</td>';
function pointDate(month,today){
  const lastDay=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),0)).getUTCDate();
  return month+'-'+String(Math.min(Number(today.slice(8)),lastDay)).padStart(2,'0');
}
function monthTable(points,today){
  const rows=points.slice(1,13).map(p=>{
    const end=pointDate(p.month,today);
    return '<tr><th scope="row">'+end+'</th>'+cell(p.income)+cell(p.spending)+cell(p.expense)+cell(p.planned)+cell(p.paid)+'</tr>';
  });
  return '<h3>未来十二个月收支</h3><div class="wp-table-wrap"><table class="wp-years wp-months"><thead><tr><th>截至</th><th>收入</th><th>习惯支出</th><th>预算支出</th><th>计划投入</th><th>可投入</th></tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
}

function outputs(result,values,range,today){
  if(!result){
    const incomplete=fields.some(([key])=>values[key]===null||values[key]===undefined||String(values[key]).trim()==='');
    const invalid=fields.find(([key,,min,max])=>!Number.isFinite(Number(values[key]))||Number(values[key])<min||Number(values[key])>max);
    const message=incomplete?'补齐起始净资产、月收入和月支出后，可查看预测。':invalid?invalid[1]+'请输入 '+fmt(invalid[2])+' 到 '+fmt(invalid[3])+' 之间的数。':'请检查输入的数值。';
    return '<p class="wp-status" role="status">'+esc(message)+'</p>';
  }
  const {last,points,firstGap,firstImprovedGap,hasVariation}=result;
  const metric=(label,value,low,high)=>'<div><small>'+label+'</small><strong class="'+(value<0?'wp-negative':'')+'">'+money(value)+'</strong>'+
    (hasVariation?'<span class="wp-rangeval">10%–90% 分位 '+money(low)+' 至 '+money(high)+'</span>':'')+'</div>';
  const suffix=hasVariation?' · 模拟中位数':'';
  const horizonValues='<h3>十年节点'+(hasVariation?' · 代表情景':'')+'</h3><table class="wp-years"><thead><tr><th scope="col">时间</th><th scope="col">当前习惯</th><th scope="col">按支出预算</th><th scope="col">按预算支出并投资</th></tr></thead><tbody>'+
    [1,3,5,10].map(i=>'<tr><th scope="row">第 '+i+' 年</th>'+cell(points[i*12].current)+cell(points[i*12].improved)+cell(points[i*12].invested)+'</tr>').join('')+
    '<tr><th scope="row">首次资金缺口</th><td>'+(firstGap||'未出现')+'</td><td>'+(last.improved===null?'缺预算':firstImprovedGap||'未出现')+'</td><td>'+(last.invested===null?'缺预算':result.firstInvestedGap||'未出现')+'</td></tr></tbody></table>';
  return '<div class="wp-metrics">'+metric('十年后 · 当前习惯'+suffix,last.median??last.current,last.low,last.high)+
    metric('十年后 · 按支出预算'+suffix,last.improvedMedian,last.improvedLow,last.improvedHigh)+metric('十年后 · 按预算支出并投资'+suffix,last.investedMedian,last.investedLow,last.investedHigh)+'</div>'+
    chart(points,range,hasVariation)+
    (range==='year'?monthTable(points,today):horizonValues)+
    (firstGap||firstImprovedGap?'<p class="wp-status">负值为预计资金缺口，融资利息按 0 计算。</p>':'');
}

export function prepareWealthProjection(rows=[],options={}){
  const today=options.today||day();
  const available=rows.filter(r=>r.kind!=='transaction'||r.data.date<=today);
  const derived=accounting(available);
  const history=wealthModelHistory(available,derived,today);
  const baseline=wealthBaseline(available,{...options,today,derived});
  return {today,baseline,history,plan:projectionBudgetPlan(available,today),scopeKey:options.scope||null};
}

export function clearWealthProjectionDrafts(){
  drafts.clear();
  horizons.clear();
}

export function mountWealthProjection(host,rows=[],options={}){
  if(!host)return;
  if(options.hidden){
    host.textContent='';
    const el=document.createElement('section');
    el.className='wp-panel';el.innerHTML='<h2>十年净资产预测</h2><p>金额已隐藏</p>';host.appendChild(el);
    delete host.wealthProjection;
    return;
  }
  const prepared=options.prepared||prepareWealthProjection(rows,options);
  const key=options.scope||prepared.scopeKey||null;
  const old=host.wealthProjection;
  if(old&&old.key===key&&host.contains(old.el)){
    old.apply(prepared);
    return;
  }
  const el=document.createElement('section');el.className='wp-panel';
  host.textContent='';host.appendChild(el);
  let fit=prepared,draft={...(key?drafts.get(key)||{}:{})},range=(key&&horizons.get(key))||'ten';
  let result,scenario;
  const settings=()=>({...fit.baseline.values,...draft});
  const input=([name,label,low,high])=>'<label>'+label+'<input type="number" inputmode="'+(low<0?'text':'decimal')+'" step="any" data-wp-name="'+name+'" min="'+low+'" max="'+high+'"></label>';
  el.innerHTML='<h2>十年净资产预测</h2><p class="wp-source" data-wp-sample></p>'+
    '<div class="wp-inputs">'+fields.slice(0,4).map(input).join('')+'</div>'+
    '<div class="wp-actions"><details><summary>收益和收支增幅</summary><div class="wp-inputs">'+fields.slice(4).map(input).join('')+'</div></details><button type="button" data-wp-reset>恢复默认</button></div>'+
    '<p class="wp-source" data-wp-budget></p><div data-wp-out></div>';
  const out=el.querySelector('[data-wp-out]');
  let selectedMonth=0;
  function bindReadout(){
    const svg=out.querySelector('.wp-chart svg');
    if(!svg)return;
    const horizon=Number(svg.getAttribute('aria-valuemax'));
    const cursor=svg.querySelector('.wp-cursor'), readout=out.querySelector('.wp-readout');
    const markers=cursor.querySelectorAll('circle'), amounts=readout.querySelectorAll('b');
    function select(index){
      selectedMonth=Math.min(horizon,Math.max(0,index));
      const point=result.points[selectedMonth], date=pointDate(point.month,fit.today);
      cursor.setAttribute('transform','translate('+chartX(selectedMonth,horizon)+' 0)');
      readout.querySelector('time').textContent=date;
      [point.current,point.improved,point.invested].forEach((v,i)=>{
        markers[i].setAttribute('visibility',Number.isFinite(v)?'visible':'hidden');
        markers[i].setAttribute('cy',chartY(v,Number(svg.dataset.top),Number(svg.dataset.extent)));
        amounts[i].textContent=money(v);
      });
      svg.setAttribute('aria-valuenow',selectedMonth);
      svg.setAttribute('aria-valuetext',date+'，当前习惯 '+money(point.current)+'，按支出预算 '+money(point.improved)+'，按预算支出并投资 '+money(point.invested));
    }
    function follow(e){
      const transform=svg.getScreenCTM();
      if(!transform)return;
      const pos=new DOMPoint(e.clientX,e.clientY).matrixTransform(transform.inverse());
      select(Math.round((pos.x-plotLeft)*horizon/plotWidth));
    }
    svg.addEventListener('pointermove',follow);
    svg.addEventListener('pointerdown',follow);
    svg.addEventListener('keydown',e=>{
      const next={ArrowLeft:selectedMonth-1,ArrowRight:selectedMonth+1,Home:0,End:horizon}[e.key];
      if(next!==undefined){e.preventDefault();select(next);}
    });
    select(selectedMonth);
  }
  function renderOutput(){
    const source=typeof draft.opening!=='undefined'?'手动输入':fit.baseline.openingLabel;
    out.innerHTML=(source?'<p class="wp-source">起始净资产 · '+esc(source)+'</p>':'')+outputs(result,scenario,range,fit.today);
    bindReadout();
  }
  function calculate(){
    scenario=settings();
    result=projectWealth(scenario,fit.today.slice(0,7),fit.history,fit.plan);
    renderOutput();
  }
  function apply(next){
    fit=next;
    const {baseline,history}=fit,values=settings(),n=history.count;
    const {expense,investment}=fit.plan.current;
    const showPlan=n=>n==null?'未设置':new Intl.NumberFormat('zh-CN',{style:'currency',currency:'CNY'}).format(n);
    el.querySelector('[data-wp-budget]').textContent='本月支出预算 '+showPlan(expense)+' · 投资计划 '+showPlan(investment)+' · 仅用当期可用结余投资';
    const label=n>=6?'历史拟合 · '+n+' 个完整月':'历史样本 '+n+' 个完整月，按输入的收支情景测算';
    const observed=history.nowcast?.observedDays||0;
    const source=baseline.historical?'月收支基准来自近半年 '+baseline.months.length+' 个完整月':'请手动填写月收支';
    el.querySelector('[data-wp-sample]').textContent=[label,source,...(observed?['本月已记录 '+observed+' 天']:[]),...(baseline.pending?['待核 '+baseline.pending+' 笔']:[])].join(' · ');
    for(const field of el.querySelectorAll('[data-wp-name]')){
      const val=values[field.dataset.wpName]??'';
      if(field.value!==String(val)&&!(field===document.activeElement&&field.dataset.wpName in draft))field.value=val;
    }
    calculate();
  }
  el.addEventListener('input',event=>{
    const name=event.target.dataset.wpName;
    if(!fields.some(([k])=>k===name))return;
    draft[name]=event.target.value;
    if(key)drafts.set(key,{...draft});
    calculate();
  });
  el.addEventListener('click',event=>{
    const choice=event.target.closest('[data-wp-range]');
    if(choice){
      range=choice.dataset.wpRange==='year'?'year':'ten';
      if(key)horizons.set(key,range);
      renderOutput();
      out.querySelector('[data-wp-range="'+range+'"]').focus({preventScroll:true});
    }else if(event.target.closest('[data-wp-reset]')){
      draft={};
      if(key)drafts.delete(key);
      apply(fit);
    }
  });
  host.wealthProjection={el,key,apply};
  apply(prepared);
}
