import {chartPalette} from './visual-theme.js';
import {day} from './domain.js';
import {netExpense,endOfMonth} from './ledger-model.js';
import {analyticsData} from './analytics.js';
import {stackChart} from './visual-charts.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const palette=chartPalette;
export function spendingAnalysis(rows,range,fmt,mode='count'){
 const data=analyticsData(rows,range,'',true),unit=range.mode==='all'?'year':range.mode==='year'?'month':(Date.parse(range.end)-Date.parse(range.start))/86400000<63?'day':'month';
 const key=d=>d.slice(0,unit==='year'?4:unit==='month'?7:10),buckets=new Map();
 const stop=range.end<day()?range.end:day();
 for(let d=new Date(range.start+'T00:00:00Z');d.toISOString().slice(0,10)<=stop;d.setUTCDate(d.getUTCDate()+1)){const k=key(d.toISOString());if(!buckets.has(k))buckets.set(k,new Map());}
 for(const t of data.summary.tx){const v=netExpense(t),map=buckets.get(key(t.date));if(!v||!map)continue;map.set(t.category,(map.get(t.category)||0)+v);}
 const columns=[...buckets].map(([k,groups])=>{
  const start=unit==='year'?k+'-01-01':unit==='month'?k+'-01':k,end=unit==='year'?k+'-12-31':unit==='month'?endOfMonth(k):k;
  return {label:k,short:unit==='year'?k:unit==='month'?k.slice(5)+'月':k.slice(8)+'日',parts:[...groups].sort(([a],[b])=>a.localeCompare(b)).map(([name,value])=>({name,value,attrs:`data-spend-category="${esc(name)}" data-from="${start<range.start?range.start:start}" data-until="${end>range.end?range.end:end}" role="button"`}))};
 });
 const bands=data.bands,field=mode==='count'?'count':'total',total=bands.reduce((n,b)=>n+b[field],0);let at=0;
 const ring=bands.map((b,i)=>{const pct=total?100*b[field]/total:0,tip=`${b.label} · ${b.count} 笔 · ${fmt(b.total)} · ${pct.toFixed(1)}%`,markup=pct?`<circle cx="100" cy="100" r="73" pathLength="100" fill="none" stroke="${palette[i]}" stroke-width="33" stroke-dasharray="${pct} ${100-pct}" stroke-dashoffset="${-at}" transform="rotate(-90 100 100)" data-chart-tip="${esc(tip)}" data-band="${i}" tabindex="0" aria-label="${esc(tip)}"/>`:'';at+=pct;return markup;}).join('');
 const bandColumns=bands.map((b,i)=>({label:b.label,short:b.label.replaceAll(' 元','').replace('不足 ','<').replace('以上','+'),parts:[{name:b.label,value:b[field],color:palette[i],tip:`${b.label} · ${b.count} 笔 · ${fmt(b.total)} · ${(total?100*b[field]/total:0).toFixed(1)}%`,attrs:`data-band="${i}"`}]}));
 const merchants=data.merchants;
 return `<section class="card section-space"><h3>分类消费趋势</h3>${stackChart(columns,fmt)}</section><section class="card section-space"><div class="flow-toolbar"><h3>单笔消费金额分布</h3><div class="section-tabs"><button data-distribution="count" aria-pressed="${mode==='count'}">按笔数</button><button data-distribution="total" aria-pressed="${mode==='total'}">按金额</button></div></div><div class="distribution-pair"><div><svg class="distribution-pie" viewBox="0 0 200 200" aria-label="消费金额区间占比">${ring}<text x="100" y="100" text-anchor="middle">${esc(mode==='count'?total+' 笔':fmt(total))}</text></svg><div class="distribution-legend">${bands.map((b,i)=>`<span data-band="${i}"><i style="background:${palette[i]}"></i>${b.label} <b>${(total?100*b[field]/total:0).toFixed(1)}%</b></span>`).join('')}</div></div>${stackChart(bandColumns,fmt,{count:mode==='count'})}</div></section><section class="card section-space"><h3>商户支出排行</h3><div class="merchant-scroll">${merchants.map((b,i)=>`<div class="analysis-rank" data-chart-tip="${esc(b.name+' · '+fmt(b.total)+' · '+b.count+' 笔')}"><span>${i+1}. ${esc(b.name)}</span><i style="width:${100*b.total/(merchants[0]?.total||1)}%"></i><b>${fmt(b.total)}</b><small>${b.count} 笔</small></div>`).join('')}</div></section>`;
}
