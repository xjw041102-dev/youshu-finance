import {metricColors} from './visual-theme.js';
import {trendData} from './explore.js';
import {money} from './domain.js';
export const metricNames={net:'净收支',income:'总收入',expense:'总支出'};
const colors=metricColors;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let charts=new Map(),index=0,sizing=[];
export function resetCharts(){for(const observer of sizing)observer.disconnect();sizing=[];charts.clear();index=0;}
export function chartPanel(rows,range,options={},title='收支趋势',hideMoney=false){
 const metric=options.metric||'net',data=trendData(rows,range,options),id='trend-'+index++,points=data.points;
 const optionsHTML=Object.entries(metricNames).map(([k,v])=>`<option value="${k}" ${metric===k?'selected':''}>${v}</option>`).join('');
 const head=`<div class="card-heading"><h3>${esc(title)}</h3><select data-chart-metric aria-label="${esc(title)}指标">${optionsHTML}</select></div>`;
 const note=metric==='balance'?'按已知余额和已录流水推算；缺失流水会影响结果。':'按交易发生时间统计；退款冲减支出，内部转账不计收支。无记录不代表没有消费。';
 if(data.unknown)return `<section class="card chart-panel">${head}<div class="balance-pending"><span>◷</span><strong>待补余额</strong><p>账户已经关联。补充某一天的日终余额后，显示余额变化曲线。</p><button class="small" data-nav="accounts">补充账户余额</button></div></section>`;
 if(!points.length)return `<section class="card chart-panel">${head}<div class="empty-chart">该时间范围暂无已发生日期</div></section>`;
 const values=points.map(p=>p.value),max=Math.max(0,...values),min=Math.min(0,...values),padding=(max-min||100)*.1,lo=min<0?min-padding:0,hi=max+padding||100;
 const left=65,right=700,top=18,bottom=220,w=right-left;const x=i=>left+(points.length===1?.5:i/(points.length-1))*w,y=v=>bottom-(v-lo)/(hi-lo)*(bottom-top);
 const multiYear=data.unit==='month'&&range.start.slice(0,4)!==range.end.slice(0,4);
 const step=Math.max(1,Math.ceil(points.length/(multiYear?8:data.unit==='month'?12:10)));let ticks=[...new Set([0,...points.map((_,i)=>i).filter(i=>i%step===0),points.length-1])];if(ticks.length>2&&ticks.at(-1)-ticks.at(-2)<step*.65)ticks.splice(-2,1);
 const tickLabel=p=>data.unit==='month'?(multiYear?p.date.slice(2,7).replace('-','年')+'月':Number(p.date.slice(5,7))+'月'):p.label;
 const yTicks=Array.from({length:5},(_,i)=>{const v=lo+(hi-lo)*i/4,yy=y(v),n=v/100;return `<line x1="${left}" y1="${yy}" x2="${right}" y2="${yy}" stroke="#e8eaf0"/><text x="${left-10}" y="${yy+4}" text-anchor="end">${hideMoney?'••':Math.abs(n)>=10000?(n/10000).toFixed(1)+'万':Math.abs(n)>=1000?Math.round(n):n.toFixed(Math.abs(n)<10?1:0)}</text>`;}).join('');
 const coords=points.map((p,i)=>`${x(i)},${y(p.value)}`).join(' '),color=colors[metric];
 charts.set(id,{points,x,y,left,right,hideMoney,metric});
 return `<section class="card chart-panel">${head}<div class="trend-head"><strong style="color:${color}">${metric==='balance'?'期末推算余额':'区间'+metricNames[metric]} ${hideMoney?'••••':money(metric==='balance'?points.at(-1).value:values.reduce((a,b)=>a+b,0))}</strong><small>${range.start} — ${range.end} · ${data.unit==='hour'?'按小时':data.unit==='month'?'按月':'按日'}</small></div><div class="trend-wrap" id="${id}"><svg viewBox="0 0 720 260" class="interactive-chart" tabindex="0" role="img" aria-label="${esc(title)}${metricNames[metric]}曲线，可用左右方向键查看各点"><g class="axis-labels">${yTicks}<text x="8" y="12">元</text>${ticks.map(i=>`<text class="x-axis-label" x="${x(i)}" y="246" text-anchor="${i===0?'start':i===points.length-1?'end':'middle'}">${tickLabel(points[i])}</text>`).join('')}</g><polygon points="${x(0)},${y(0)} ${coords} ${x(points.length-1)},${y(0)}" fill="${color}" opacity=".09"/><polyline points="${coords}" fill="none" stroke="${color}" stroke-width="2.8" stroke-linejoin="round"/>${points.length===1?`<circle cx="${x(0)}" cy="${y(points[0].value)}" r="4" fill="${color}"/>`:''}<g class="chart-cursor" visibility="hidden"><line y1="${top}" y2="${bottom}" stroke="${color}" stroke-dasharray="4 4"/><circle r="5" fill="${color}" stroke="white" stroke-width="2"/></g><rect x="${left}" y="${top}" width="${w}" height="${bottom-top}" fill="transparent"/></svg><div class="chart-tooltip" role="status" hidden></div></div></section>`;
}
function locate(wrap,index){const c=charts.get(wrap.id);if(!c)return;const i=Math.max(0,Math.min(c.points.length-1,index)),p=c.points[i];wrap.dataset.point=i;const cursor=wrap.querySelector('.chart-cursor');cursor.setAttribute('visibility','visible');cursor.querySelector('line').setAttribute('x1',c.x(i));cursor.querySelector('line').setAttribute('x2',c.x(i));cursor.querySelector('circle').setAttribute('cx',c.x(i));cursor.querySelector('circle').setAttribute('cy',c.y(p.value));const tip=wrap.querySelector('.chart-tooltip');tip.hidden=false;tip.textContent=p.date.replace('T',' ').slice(0,16)+' · '+metricNames[c.metric]+' '+(c.hideMoney?'••••':money(p.value))+' · '+p.count+' 笔';tip.style.left=Math.max(0,Math.min(wrap.clientWidth-tip.offsetWidth,c.x(i)/720*wrap.clientWidth-tip.offsetWidth/2))+'px';}
function fitAxis(svg){
 const labels=[...svg.querySelectorAll('.x-axis-label')];for(const label of labels)label.style.visibility='visible';
 if(labels.length<2)return;const last=labels.at(-1).getBoundingClientRect();let right=labels[0].getBoundingClientRect().right;
 for(const label of labels.slice(1,-1)){const box=label.getBoundingClientRect();if(box.left<right+5||box.right>last.left-5)label.style.visibility='hidden';else right=box.right;}
}
export function bindCharts(root){
 root.querySelectorAll('.trend-wrap').forEach(wrap=>{const svg=wrap.querySelector('svg');fitAxis(svg);if(typeof ResizeObserver!=='undefined'){const observer=new ResizeObserver(()=>fitAxis(svg));observer.observe(wrap);sizing.push(observer);}svg.addEventListener('pointermove',e=>{const c=charts.get(wrap.id),r=svg.getBoundingClientRect();if(!c)return;const vx=(e.clientX-r.left)/r.width*720;locate(wrap,Math.round((vx-c.left)/(c.right-c.left)*(c.points.length-1)));});svg.addEventListener('pointerdown',e=>{svg.focus();});svg.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();locate(wrap,e.key==='Home'?0:e.key==='End'?1e9:Number(wrap.dataset.point||0)+(e.key==='ArrowRight'?1:-1));}});svg.addEventListener('focus',()=>locate(wrap,Number(wrap.dataset.point||0)));});
}
