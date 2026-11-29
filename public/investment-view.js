import {seriesColors,holdingColor} from './visual-theme.js';
import {active,day} from './domain.js';
import {assetPie} from './asset-pie.js';
import {palette} from './funding.js';
import {esc} from './finance-pages.js';
import {targets,sourceUrl,quoteSymbol} from './investment-rules.js';
import {makePortfolio,forecastScenarios,scenarioNames} from './portfolio-forecast.js';
const tones=seriesColors;
// Bounds are in the selected display currency. Keep even a sub-unit range legible.
export function forecastAxis(low,high){
 const span=Math.max(2,high-low);
 const targetStep=Math.max(1,span/5);
 const scale=10**Math.floor(Math.log10(targetStep));
 const factor=targetStep/scale;
 const step=(factor<1.5?1:factor<3.5?2:factor<7.5?5:10)*scale;
 const margin=low===high?step:0;
 const min=Math.floor((low-margin)/step)*step,max=Math.ceil((high+margin)/step)*step;
 return {min,max,step};
}
function detailChart(points,fmt,centsPerUnit){
 const small=matchMedia('(max-width:760px)').matches;
 const w=small?430:920,h=small?258:330,left=small?65:82,right=w-22,top=18,bottom=h-37;
 const values=points.flatMap(line=>line.map(p=>p.value)),low=Math.min(...values)/centsPerUnit,high=Math.max(...values)/centsPerUnit;
 const {min,max,step}=forecastAxis(low,high);
 const len=points[0].length,x=i=>left+i/(len-1)*(right-left),y=v=>bottom-(v/centsPerUnit-min)/(max-min)*(bottom-top);
 let markup='';
 for(let tick=min;tick<=max;tick+=step){const v=tick*centsPerUnit;markup+=`<line x1="${left}" x2="${right}" y1="${y(v)}" y2="${y(v)}" stroke="#e1e6eb"/><text x="${left-6}" y="${y(v)+4}" text-anchor="end">${esc(fmt(Math.round(v),true))}</text>`;}
 const ticks=small?4:6;for(let i=0;i<ticks;i++){const j=Math.round(i*(len-1)/(ticks-1));markup+=`<text x="${x(j)}" y="${h-11}" text-anchor="${i===0?'start':i===ticks-1?'end':'middle'}">${points[0][j].date.slice(0,7)}</text>`;}
 points.forEach((line,i)=>markup+=`<polyline fill="none" stroke="${tones[i]}" stroke-width="2.6" points="${line.map((p,j)=>x(j).toFixed(2)+','+y(p.value).toFixed(2)).join(' ')}"/>`);
 return `<svg id="wealth-timeline" data-left="${left}" data-right="${right}" tabindex="0" role="slider" aria-label="预测日期" aria-valuemin="0" aria-valuemax="${len-1}" viewBox="0 0 ${w} ${h}">${markup}<line id="wealth-cross" x1="0" x2="0" y1="${top}" y2="${bottom}" stroke="#6c7683" stroke-dasharray="3 3"/></svg>`;
}
export function createInvestmentView(ctx){
 const {api,rows,modal,render,hidden}=ctx;
 let currency='CNY',horizon=120,sort='value',path=[],series={},attempted='',refreshing=false,domain='board',activeIndex=null,chart=null,refreshResult='';
 try{series=JSON.parse(localStorage.getItem('youshu-public-quote-series-v1')||'{}');}catch{}
 const currencyFmt=(n,short=false)=>{if(hidden())return '••••';const fx=currency==='USD'?series['CNY=X']?.price:1;if(!fx||n==null)return '—';return new Intl.NumberFormat('zh-CN',{style:'currency',currency,maximumFractionDigits:short?0:2,minimumFractionDigits:short?0:2}).format(n/100/fx);};
 const sign=n=>(n>0?'+':'')+currencyFmt(n);
 function holdingChange(h){
  const q=h.quote;
  if(!q||q.unavailable||!q.previous||q.date<h.asOf)return warn;
  const change=(q.price/q.previous-1)*100;
  const pct=(change>0?'+':'')+change.toFixed(2)+'%';
  return h.gain==null?`<span class="${change>0?'rise':change<0?'fall':''}" title="标的涨跌幅；持仓份额待补">${pct}</span>`:
   `${sign(h.gain)} <small>(${pct})</small>`;
 }
 const warn='<span class="price-alert" role="img" aria-label="涨跌行情不可用" title="涨跌行情不可用">!</span>';
 function saveCache(){try{localStorage.setItem('youshu-public-quote-series-v1',JSON.stringify(series));}catch{}}
 async function load(force=false){
  const all=active(rows(),'investment').filter(p=>p.status!=='closed').map(quoteSymbol).filter(Boolean);
  const symbols=[...new Set([...targets.map(t=>t.symbol),'CNY=X',...all])].sort();
  const key=day()+'|'+symbols.join(',');
  if(refreshing||(!force&&attempted===key))return;
  refreshing=true;attempted=key;refreshResult='';let succeeded=0,failed=0;
  if(force&&document.querySelector('.invest-workspace'))render();
  try{
   if(!Object.keys(series).length){try{series=await api('/api/market-reference');saveCache();if(document.querySelector('.invest-workspace')&&!document.querySelector('dialog[open]'))render();}catch{}}
   const queue=[...symbols];
   await Promise.all(Array.from({length:4},async()=>{while(queue.length){const s=queue.shift();try{const q=await api('/api/market-series?symbol='+encodeURIComponent(s));if(!q.price||!q.months)throw Error();series[s]=q;succeeded++;}catch{failed++;if(series[s])series[s]={...series[s],unavailable:true};}}}));
   saveCache();
  }finally{refreshing=false;if(force)refreshResult=failed?(succeeded?`已更新 ${succeeded} 项，${failed} 项暂不可用`:'行情暂不可用，请重试'):'✓ 行情已更新';if(document.querySelector('.invest-workspace')&&!document.querySelector('dialog[open]'))render();}
 }
 function updateRules(p){
  const links=targets.map(t=>`<div class="list-line"><b class="grow">${t.name}</b><a href="${sourceUrl(t.symbol)}" target="_blank" rel="noopener noreferrer">${esc(t.symbol)} ↗</a></div>`).join('');
  const details=p.positions.map(h=>`<div class="list-line"><span class="grow">${esc(h.name)}</span>${h.symbolKey?`<a href="${sourceUrl(h.symbolKey)}" target="_blank" rel="noopener noreferrer">${esc(h.symbolKey)} ↗</a>`:'账户快照'} · ${esc(h.quote?.date||h.asOf||'—')}</div>`).join('');
  modal('更新规则',`<h3>目标镜像</h3>${links}<h3>实际持仓</h3>${details}<p>有数量时按最新价格 × 数量估值；基金使用公布净值。缺少数量时沿用账户快照。日盈亏以持仓数量和前一交易日收盘价计算；美元资产同时折算汇率。</p><a href="${sourceUrl('CNY=X')}" target="_blank" rel="noopener noreferrer">美元兑人民币原数据 ↗</a><p>回测使用复权月收益。十年回放历史同月，一年使用同月均值；缺历史月份用已有同月均值。没有收益序列的产品按快照价值持平测算。</p>`,true);
 }
 function board(p){
  const groups=new Map();
  for(const h of p.positions.filter(h=>h.value>=100)){if(!groups.has(h.tag))groups.set(h.tag,[]);groups.get(h.tag).push({id:h.id,kind:'investment',name:h.name,value:h.value,children:[]});}
  if(p.cash>0)groups.set('现金',[{name:'券商现金',value:p.cash,children:[]}]);
  const children=[...groups].map(([name,items],i)=>({name,children:items,color:holdingColor(name),value:items.reduce((s,x)=>s+x.value,0)})).sort((a,b)=>b.value-a.value);
  const tree={name:'投资资产',children,value:p.invested};
  const pie=assetPie(tree,path,currencyFmt).replaceAll('data-ring-path','data-invest-path').replaceAll('data-funding="ring-back"','data-invest-action="back"');
  const cards=targets.map(t=>{
   const members=p.positions.filter(h=>h.target===t.symbol),actual=members.reduce((n,h)=>n+h.value,0),target=p.invested*t.weight/100,percent=target?100*actual/target:0;
   const gain=members.some(h=>h.gain==null)?null:members.reduce((n,h)=>n+h.gain,0);
   return `<div class="target-card" style="--target-color:${holdingColor(t.tag)}"><div><strong>${t.name}</strong><small>${t.weight}%</small></div><b>${currencyFmt(actual)} <small>/ ${currencyFmt(target)}</small></b><div class="flow-meter"><i style="width:${Math.min(100,percent)}%;background:${holdingColor(t.tag)};opacity:${.55+t.weight/70}"></i></div><div><small>完成 ${percent.toFixed(1)}%</small><span class="${gain>0?'rise':gain<0?'fall':''}">今日 ${gain==null?warn:sign(gain)}</span></div></div>`;
  }).join('');
  const sorted=p.positions.filter(h=>h.value>=100).sort((a,b)=>(sort==='tag'?a.tag.localeCompare(b.tag,'zh-CN'):0)||b.value-a.value);
  return `<section class="card"><div class="card-heading"><h3>资产构成</h3><strong>${currencyFmt(p.invested)}</strong></div>${pie}</section>
  <section class="section-space"><div class="flow-toolbar"><h3>目标配比</h3><button data-action="public-targets">设置配比</button><button class="link" data-invest-action="rules">更新规则 ↗</button><button data-invest-action="refresh" aria-busy="${refreshing}" ${refreshing?'disabled':''}>${refreshing?'更新中…':'刷新行情'}</button><span class="quote-refresh-status" role="status" aria-live="polite">${esc(refreshResult)}</span></div><div class="target-grid">${cards||'<p>尚未设置投资目标</p>'}</div></section>
  <section class="card section-space"><div class="flow-toolbar"><h3>实际持仓</h3><select id="hold-sort" aria-label="持仓排序"><option value="value">按持仓金额</option><option value="tag" ${sort==='tag'?'selected':''}>按持仓种类</option></select><button data-action="add-investment" class="primary">添加持仓</button></div><div class="table-wrap"><table><thead><tr><th>标的</th><th>种类</th><th>市值</th><th>当日表现</th></tr></thead><tbody>${sorted.map(h=>`<tr><td><button class="link" data-edit="${esc(h.id)}">${esc(h.name)}</button></td><td><span style="--holding:${holdingColor(h.tag)}" class="holding-tag ht-${['美元债券','人民币债券','美元股指','人民币股指','黄金','美元固收','人民币固收','其他'].indexOf(h.tag)}">${h.tag}</span></td><td>${currencyFmt(h.value)}</td><td class="${h.gain>0?'rise':h.gain<0?'fall':''}">${holdingChange(h)}</td></tr>`).join('')}</tbody></table></div></section>
  <section class="card section-space"><h3>已结束投资 · 已实现损益</h3>${p.closed.map(h=>`<div class="list-line"><span class="grow">${esc(h.name)}</span><strong class="${h.realizedPnlCents<0?'fall':'rise'}">${sign(h.realizedPnlCents*(h.fx||1))}</strong></div>`).join('')||'<p>暂无已结束投资</p>'}</section>`;
 }
 function projection(r,p){
  chart=forecastScenarios(r,p,series,day(),horizon);
  const controls=`<div class="flow-toolbar"><h3>总资产预测</h3><button data-invest-action="refresh">刷新行情</button><button data-horizon="12" aria-pressed="${horizon===12}">未来一年</button><button data-horizon="120" aria-pressed="${horizon===120}">未来十年</button></div>`;
  if(!chart)return controls+'<div class="card">等待账户余额、完整月份账单及历史行情</div>';
  const points=chart.points,labels=scenarioNames.map((n,i)=>`<span><i style="background:${tones[i]}"></i>${n}</span>`).join('');
  const indices=points[0].map((p,i)=>i).filter(i=>i>0&&(i%(horizon===120?12:4)===0||i===points[0].length-1));
  const table=indices.map(i=>`<tr><td>${points[0][i].date}</td>${points.map(series=>`<td class="${series[i].value>=series[0].value?'rise':'fall'}">${currencyFmt(series[i].value)}</td>`).join('')}</tr>`).join('');
  return `<section class="card forecast-v2">${controls}<div class="forecast-legend">${labels}</div>${detailChart(points,currencyFmt,100*(currency==='USD'?(series['CNY=X']?.price||1):1))}<div id="prediction-readout"></div></section><section class="card section-space"><h3>预测节点</h3><div class="table-wrap"><table><thead><tr><th>日期</th>${scenarioNames.map(n=>'<th>'+n+'</th>').join('')}</tr></thead><tbody>${table}</tbody></table></div></section>`;
 }
 function view(tab){
  domain=tab==='projection'?'projection':'board';const r=rows(),p=makePortfolio(r,series);
  return `<div class="invest-workspace"><div class="flow-toolbar"><div class="section-tabs"><button data-investment-tab="board" aria-pressed="${domain==='board'}">综合看板</button><button data-investment-tab="projection" aria-pressed="${domain==='projection'}">财务预测</button></div><select id="invest-currency" aria-label="投资显示币种"><option value="CNY">RMB</option><option value="USD" ${currency==='USD'?'selected':''}>USD</option></select></div>${domain==='board'?board(p):projection(r,p)}</div>`;
 }
 function readout(i){
  const svg=document.querySelector('#wealth-timeline');if(!svg||!chart)return;
  const lines=chart.points,max=lines[0].length-1;activeIndex=Math.max(0,Math.min(max,i));const x=+svg.dataset.left+activeIndex/max*(svg.dataset.right-svg.dataset.left),line=svg.querySelector('#wealth-cross');line.setAttribute('x1',x);line.setAttribute('x2',x);svg.setAttribute('aria-valuenow',activeIndex);
  const d=lines[0][activeIndex].date;svg.setAttribute('aria-valuetext',d);
  document.querySelector('#prediction-readout').innerHTML=`<strong>${d}</strong><div class="prediction-cells">${lines.map((line,k)=>{const p=line[activeIndex];return `<div style="border-color:${tones[k]}"><small>${scenarioNames[k]}</small><b>${currencyFmt(p.value)}</b><div class="forecast-detail ${p.flow<0?'fall':p.flow>0?'rise':''}"><span>净收支</span><strong>${sign(p.flow)}</strong></div><div class="forecast-detail ${p.pnl<0?'fall':p.pnl>0?'rise':''}"><span>投资收益</span><strong>${sign(p.pnl)}</strong></div></div>`;}).join('')}</div>`;
 }
 function bind(){
  const svg=document.querySelector('#wealth-timeline');
  if(svg){readout(activeIndex??0);const point=e=>{const xy=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());readout(Math.round((xy.x-svg.dataset.left)/(svg.dataset.right-svg.dataset.left)*(chart.points[0].length-1)));};
   svg.onpointermove=point;svg.onpointerdown=point;svg.onkeydown=e=>{if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();readout(activeIndex+(e.key==='ArrowRight'?1:-1));}};
  }
  
 }
 document.addEventListener('change',e=>{if(e.target.id==='invest-currency'){currency=e.target.value;render();}if(e.target.id==='hold-sort'){sort=e.target.value;render();}});
 document.addEventListener('click',e=>{
  const t=e.target.closest('[data-invest-action],[data-invest-path],[data-horizon]');if(!t)return;
  if(t.dataset.investPath){if(t.dataset.ringLeaf){ctx.edit(t.dataset.ringLeaf);return;}path=JSON.parse(t.dataset.investPath);render();}
  if(t.dataset.horizon){horizon=+t.dataset.horizon;activeIndex=0;render();}
  if(t.dataset.investAction==='back'){path.pop();render();}
  if(t.dataset.investAction==='refresh')load(true);
  if(t.dataset.investAction==='rules')updateRules(makePortfolio(rows(),series));
 });
 return {view,bind};
}
