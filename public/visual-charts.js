import {colorOf} from './explore.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let serial=0;
const fitCharts=new Map();
export function niceAxis(low,high){
 const raw=Math.max(1,(high-low)/4),p=10**Math.floor(Math.log10(raw)),v=raw/p;
 const step=(v<=1?1:v<=2?2:v<=5?5:10)*p;
 return {min:Math.floor(Math.min(0,low)/step)*step,max:Math.max(step,Math.ceil(high/step)*step),step};
}
export function stackChart(columns,fmt,{budget=null,average=null,count=false,fit=false,width=null,fitKey=null}={}){
 const key=fitKey||('fit-'+(++serial));
 if(fit&&!fitKey)fitCharts.set(key,{columns,fmt,options:{budget,average,count,fit:true,fitKey:key}});
 const w=fit?(width||900):Math.max(680,columns.length*46+80),h=fit?280:320,L=fit&&w<500?52:76,R=w-18,T=32,B=fit?232:270;
 const sums=columns.map(c=>c.parts.reduce((n,p)=>n+p.value,0));
 const high=Math.max(budget||0,average||0,...columns.map(c=>c.parts.reduce((n,p)=>n+Math.max(0,p.value),0)),1);
 const low=Math.min(0,average||0,...columns.map(c=>c.parts.reduce((n,p)=>n+Math.min(0,p.value),0)));
 const axis=niceAxis(low,high),y=v=>B-(v-axis.min)/(axis.max-axis.min)*(B-T),stepX=(R-L)/Math.max(1,columns.length),bw=Math.min(48,stepX*.62),id='bars-'+(++serial);
 const format=v=>count?String(Math.round(v)):fmt(Math.round(v));
 const labelStep=fit?Math.max(1,Math.ceil(32/stepX)):1;
 const labelled=[];for(const [i,total] of sums.entries())if(total!==0)labelled.push(i);
 const showLabels=new Set();
 for(const i of labelled.sort((a,b)=>Math.abs(sums[b])-Math.abs(sums[a])))if(![...showLabels].some(j=>Math.abs(j-i)*stepX<56))showLabels.add(i);
 let grid=`<rect x="${L}" y="${T}" width="${R-L}" height="${B-T}" fill="#faf8f5"/>`;
 for(let i=0;i<=columns.length;i++)if(i%labelStep===0||i===columns.length)grid+=`<line x1="${L+i*stepX}" x2="${L+i*stepX}" y1="${T}" y2="${B}" stroke="#dfe2e5" stroke-width=".8" stroke-dasharray="3 3"/>`;
 for(let v=axis.min;v<=axis.max;v+=axis.step)grid+=`<line x1="${L}" x2="${R}" y1="${y(v)}" y2="${y(v)}" stroke="#d9dde1" stroke-width=".8"/><text x="${L-8}" y="${y(v)+4}" text-anchor="end">${esc(format(v).replace(/\.00$/,""))}</text>`;
 const bars=columns.map((c,i)=>{
  const x=L+stepX*(i+.5),total=sums[i],positive=c.parts.reduce((n,p)=>n+Math.max(0,p.value),0),negative=c.parts.reduce((n,p)=>n+Math.min(0,p.value),0);
  let pos=0,neg=0;
  const segments=c.parts.filter(p=>p.value!==0).map(p=>{
   const from=p.value>0?pos:neg,to=from+p.value;if(p.value>0)pos=to;else neg=to;
   const share=total?100*p.value/total:0;
   const tip=p.tip||`${c.label} · ${p.name}\n${format(p.value)} · ${share.toFixed(1)}%`;
   return `<rect x="${x-bw/2}" y="${Math.min(y(from),y(to))}" width="${bw}" height="${Math.abs(y(to)-y(from))}" fill="${p.color||colorOf(p.name)[0]}" data-chart-tip="${esc(tip)}" ${p.attrs||''} tabindex="0" aria-label="${esc(tip)}"/>`;
  }).join('');
  return `<defs><clipPath id="${id}-${i}"><rect x="${x-bw/2}" y="${y(positive)}" width="${bw}" height="${Math.max(0,y(negative)-y(positive))}" rx="3"/></clipPath></defs><g clip-path="url(#${id}-${i})">${segments}</g>${!fit||showLabels.has(i)?`<text x="${x}" y="${y(positive)-8}" text-anchor="middle" class="bar-total">${esc(format(total))}</text>`:''}${!fit||(i%labelStep===0&&(columns.length-1-i)*stepX>=44)||i===columns.length-1?`<text x="${x}" y="${B+23}" text-anchor="${i===columns.length-1?'end':i===0?'start':'middle'}">${esc(c.short||c.label)}</text>`:''}`;
 }).join('');
 const rule=budget===null?'':`<line class="budget-reference" x1="${L}" x2="${R}" y1="${y(budget)}" y2="${y(budget)}" stroke="#b7ada1" stroke-width="1.2" stroke-dasharray="3 4"/>`;
 const avg=average===null?'':`<g class="average-reference" data-chart-tip="日均消费 ${esc(fmt(average))}" aria-label="日均消费 ${esc(fmt(average))}" tabindex="0"><line x1="${L}" x2="${R}" y1="${y(average)}" y2="${y(average)}" stroke="#30c75a" stroke-width="1.4" stroke-dasharray="6 5"/><text x="${R-4}" y="${y(average)-7}" text-anchor="end" style="fill:#279f49;font-weight:600;paint-order:stroke;stroke:#faf8f5;stroke-width:3px">平均 ${esc(fmt(average))}</text></g>`;

 return `<div class="${fit?'visual-fit':'visual-scroll'}" ${fit?`data-fit-chart="${key}"`: ''}><svg class="visual-chart" style="min-width:${fit?0:w}px" viewBox="0 0 ${w} ${h}" role="img" aria-label="${count?'笔数':'金额'}统计"><text x="${L}" y="15">${count?'笔':'元'}</text>${grid}${bars}${rule}${avg}</svg></div>`;
}
export function cumulativeChart(daily,m,limit,fmt,cut=daily.length){
 const w=typeof matchMedia!=='undefined'&&matchMedia('(max-width:760px)').matches?360:760,L=w<500?60:80,R=w-22,T=25,B=240,h=280;let sum=0;
 const values=daily.slice(0,cut).map(v=>(sum+=v));
 const a=niceAxis(Math.min(0,...values),Math.max(limit,...values)),y=v=>B-(v-a.min)/(a.max-a.min)*(B-T),x=i=>L+i/Math.max(1,daily.length-1)*(R-L);
 let grid='';for(let v=a.min;v<=a.max;v+=a.step)grid+=`<line x1="${L}" x2="${R}" y1="${y(v)}" y2="${y(v)}" stroke="#dfe6eb"/><text x="${L-8}" y="${y(v)+4}" text-anchor="end">${esc(fmt(v).replace(/\.00$/,""))}</text>`;
 for(let i=0;i<daily.length;i++)if(i%5===0||i===daily.length-1)grid+=`<text x="${x(i)}" y="264" text-anchor="${i===daily.length-1?'end':'middle'}">${i+1}日</text>`;
 const points=values.map((v,i)=>x(i)+','+y(v)).join(' '),cells=values.map((v,i)=>{
 const budget=limit*(i+1)/daily.length,tip=`${m}-${String(i+1).padStart(2,'0')}\n累计消费 ${fmt(v)}\n预算进度 ${fmt(budget)} · 已用 ${(v/limit*100).toFixed(1)}%`;
 return `<rect x="${x(i)-(R-L)/(daily.length-1)/2}" y="${T}" width="${(R-L)/(daily.length-1)}" height="${B-T}" fill="transparent" data-cross-x="${x(i)}" data-cross-y="${y(v)}" data-chart-tip="${esc(tip)}" tabindex="0" aria-label="${esc(tip)}"/>`;
 }).join('');
 return `<svg class="visual-chart cumulative-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="累计消费与预算进度">${grid}<path d="M${L} ${y(limit/daily.length)} L${R} ${y(limit)}" stroke="#b7ada1" stroke-width="2" stroke-dasharray="6 4" fill="none"/><polyline points="${points}" fill="none" stroke="#c46b3c" stroke-width="3"/>${cells}<g class="chart-crosshair" visibility="hidden" pointer-events="none"><line y1="${T}" y2="${B}" stroke="#63839c" stroke-width="1.2" stroke-dasharray="4 3"/><circle r="4" fill="#c46b3c" stroke="white" stroke-width="2"/></g></svg><div class="visual-legend"><span style="color:#c46b3c">━ 实际消费</span><span style="color:#8b7d70">┄ 预算进度</span></div>`;
}
export function initChartTips(){
 if(typeof document==='undefined'||document.getElementById('chart-tooltip'))return;
 const tip=document.createElement('div');tip.id='chart-tooltip';tip.setAttribute('role','tooltip');tip.hidden=true;document.body.append(tip);
 let current=null;
 const cross=target=>{document.querySelectorAll('.chart-crosshair').forEach(n=>n.setAttribute('visibility','hidden'));if(!target?.dataset.crossX)return;const g=target.closest('svg')?.querySelector('.chart-crosshair');if(!g)return;g.setAttribute('visibility','visible');const line=g.querySelector('line'),dot=g.querySelector('circle');line.setAttribute('x1',target.dataset.crossX);line.setAttribute('x2',target.dataset.crossX);dot.setAttribute('cx',target.dataset.crossX);dot.setAttribute('cy',target.dataset.crossY);};
 const observed=new Map();
 const resize=new ResizeObserver(entries=>{for(const {target,contentRect} of entries){const config=fitCharts.get(target.dataset.fitChart),w=Math.round(contentRect.width);if(!config||w<100||observed.get(target)===w)continue;observed.set(target,w);const holder=document.createElement('div');holder.innerHTML=stackChart(config.columns,config.fmt,{...config.options,width:w});target.innerHTML=holder.firstElementChild.innerHTML;}});
 const attach=()=>{for(const el of document.querySelectorAll('[data-fit-chart]'))if(!observed.has(el)){observed.set(el,0);resize.observe(el);}for(const [el] of observed)if(!el.isConnected){resize.unobserve(el);observed.delete(el);fitCharts.delete(el.dataset.fitChart);}};
 const show=(target,x,y)=>{current=target;cross(target);tip.textContent=target.dataset.chartTip;tip.hidden=false;const b=tip.getBoundingClientRect();tip.style.left=Math.max(8,Math.min(x+14,innerWidth-b.width-8))+'px';tip.style.top=Math.max(8,Math.min(y+14,innerHeight-b.height-8))+'px';};
 const hide=()=>{current=null;cross(null);tip.hidden=true;};
 document.addEventListener('pointermove',e=>{const t=e.target.closest('[data-chart-tip]');if(t)show(t,e.clientX,e.clientY);else hide();});
 document.addEventListener('pointerdown',e=>{const t=e.target.closest('[data-chart-tip]');if(t)show(t,e.clientX,e.clientY);else hide();});
 document.addEventListener('focusin',e=>{const t=e.target.closest('[data-chart-tip]');if(t){const b=t.getBoundingClientRect();show(t,b.x+b.width/2,b.y);}});
 document.addEventListener('focusout',hide);document.addEventListener('keydown',e=>{if(e.key==='Escape')hide();});
 window.addEventListener('scroll',()=>{tip.hidden=true;},true);window.addEventListener('resize',hide);
 new MutationObserver(()=>{attach();if(current&&!current.isConnected)hide();}).observe(document.getElementById('main')||document.body,{childList:true,subtree:true});attach();
}
