import {base,active,budgetPeriod,budgetKey} from './domain.js';
import {scopeSummary,colorOf} from './explore.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function filteredTransactions(tx,{category='',categories=[],type='',search=''}={}){return tx.filter(t=>(!category||t.category===category)&&(!categories.length||categories.includes(t.category))&&(!type||t.type===type)&&(!search||[t.merchant,t.purpose,t.note,t.category].some(v=>v?.toLowerCase().includes(search.toLowerCase()))));}
export function analyticsData(rows,range,bookId='',net=false){
 const s=scopeSummary(rows,range,{bookId}),expenses=s.tx.filter(t=>t.type==='expense'),refunds=s.tx.filter(t=>t.type==='refund'),byCategory=Object.create(null),merchants=Object.create(null),monthly=Object.create(null),bands=[{label:'不足 20 元',min:0,max:2000},{label:'20—50 元',min:2000,max:5000},{label:'50—100 元',min:5000,max:10000},{label:'100—300 元',min:10000,max:30000},{label:'300—500 元',min:30000,max:50000},{label:'500—1000 元',min:50000,max:100000},{label:'1000—3000 元',min:100000,max:300000},{label:'3000 元以上',min:300000,max:Infinity}].map(b=>({...b,count:0,total:0}));
 for(let date=range.start.slice(0,7);date<=range.end.slice(0,7);){monthly[date]={income:0,expense:0,refund:0,categories:Object.create(null)};let d=new Date(date+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+1);date=d.toISOString().slice(0,7);}
 for(const t of s.tx){const m=monthly[t.date.slice(0,7)],a=base(t);if(['income','expense','refund'].includes(t.type))m[t.type]+=a;if(t.type==='expense'){byCategory[t.category]=(byCategory[t.category]||0)+a;const name=t.merchant||t.category;merchants[name]??={name,count:0,total:0,category:t.category};merchants[name].count++;merchants[name].total+=a;m.categories[t.category]=(m.categories[t.category]||0)+a;}}
 const linked=new Map();
 for(const t of active(rows,'transaction'))if(t.type==='refund'&&t.refundOf)linked.set(t.refundOf,(linked.get(t.refundOf)||0)+base(t));
 for(const t of expenses){const value=Math.max(0,base(t)-(linked.get(t.id)||0));
 if(net){const merchant=merchants[t.merchant||t.category];merchant.total-=base(t)-value;if(!value)merchant.count--;}
if(!value)continue;const band=bands.find(b=>value>=b.min&&value<b.max);band.count++;band.total+=value;}
 if(net){
  for(const t of refunds){const n=base(t),m=monthly[t.date.slice(0,7)];byCategory[t.category]=(byCategory[t.category]||0)-n;m.categories[t.category]=(m.categories[t.category]||0)-n;}
  for(const m of Object.values(monthly))m.expense-=m.refund;
 }
 return {summary:s,expenses,refund:refunds.reduce((a,t)=>a+base(t),0),grossExpense:expenses.reduce((a,t)=>a+base(t),0),categories:Object.entries(byCategory).sort((a,b)=>b[1]-a[1]),merchants:Object.values(merchants).sort((a,b)=>b.total-a.total),monthly,bands};
}
export function donutChart(categories,fmt){
 if(categories.some(([,v])=>v<0))return '<div class="signed-category-list">'+categories.map(([c,v])=>`<div class="list-line"><span class="grow">${esc(c)}</span><strong>${esc(fmt(v))}</strong></div>`).join('')+'</div>';
 const total=categories.reduce((a,[,v])=>a+v,0);if(!total)return '<div class="empty-chart">暂无消费记录</div>';
 let at=0;const arcs=categories.map(([category,amount])=>{const length=amount/total*100;const circle=`<circle data-category-drill="${esc(category)}" role="button" tabindex="0" data-chart-tip="${esc(category)} · ${esc(fmt(amount))} · ${length.toFixed(1)}%" aria-label="${esc(category)} · ${esc(fmt(amount))} · ${length.toFixed(1)}%" cx="100" cy="100" r="76" pathLength="100" fill="none" stroke="${colorOf(category)[0]}" stroke-width="32" stroke-dasharray="${length} ${100-length}" stroke-dashoffset="${-at}" transform="rotate(-90 100 100)"></circle>`;at+=length;return circle;}).join('');
 return `<div class="donut-layout"><svg viewBox="0 0 200 200" role="img" aria-label="消费分类占比">${arcs}<text x="100" y="92" text-anchor="middle" class="donut-label">总支出</text><text x="100" y="114" text-anchor="middle" class="donut-total">${esc(fmt(total))}</text></svg><div class="donut-legend">${categories.map(([c,n])=>`<button data-category-drill="${esc(c)}"><i style="background:${colorOf(c)[0]}"></i><span>${esc(c)}</span><b>${(n/total*100).toFixed(1)}%</b><small>${esc(fmt(n))}</small></button>`).join('')}</div></div>`;
}
export function monthlyDrillRange(month,range){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error('月份无效');
 const start=month+'-01',end=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),0)).toISOString().slice(0,10);
 const clipped={start:start<range.start?range.start:start,end:end>range.end?range.end:end};
 if(clipped.start>clipped.end)throw Error('月份不在图表范围内');
 return {...clipped,mode:clipped.start===start&&clipped.end===end?'month':'custom'};
}
export function monthlyComposition(data,fmt){
 if(Object.values(data.monthly).some(m=>Object.values(m.categories).some(v=>v<0)))return '<div class="table-wrap"><table><thead><tr><th>月份</th>'+data.categories.map(([c])=>`<th>${esc(c)}</th>`).join('')+'<th>净消费</th></tr></thead><tbody>'+Object.entries(data.monthly).map(([m,d])=>`<tr><td>${m}</td>${data.categories.map(([c])=>`<td>${esc(fmt(d.categories[c]||0))}</td>`).join('')}<td>${esc(fmt(d.expense))}</td></tr>`).join('')+'</tbody></table></div>';
 const cats=data.categories.slice(0,5).map(([c])=>c),entries=Object.entries(data.monthly),max=Math.max(1,...entries.map(([,m])=>m.expense));
 return `<div class="composition-scroll"><div class="composition-chart" style="min-width:${Math.max(450,entries.length*48)}px">${entries.map(([date,m])=>{
  const rest=Object.keys(m.categories).filter(c=>!cats.includes(c));
  const segments=[...cats.map(c=>({name:c,categories:[c],value:m.categories[c]||0,color:colorOf(c)[0]})),{name:'其他分类',categories:rest,value:rest.reduce((sum,c)=>sum+m.categories[c],0),color:'#b0b9c7'}];
  return `<div class="composition-column"><button class="composition-total" data-month-drill="${date}" aria-label="${date} 全部支出 ${esc(fmt(m.expense))}">${esc(fmt(m.expense))}</button><span class="composition-stack" style="height:${Math.max(1,m.expense/max*160)}px">${segments.filter(s=>s.value>0).map(s=>`<button class="composition-segment" data-month-drill="${date}" data-drill-categories="${esc(JSON.stringify(s.categories))}" style="height:${s.value/m.expense*100}%;background:${s.color}" title="${esc(s.name)} ${esc(fmt(s.value))}" aria-label="${date} ${esc(s.name)} ${esc(fmt(s.value))}"></button>`).join('')}</span><button class="composition-month" data-month-drill="${date}" aria-label="查看${date}全部支出">${date.slice(2)}</button></div>`;
 }).join('')}</div></div><div class="chart-legend">${[...cats,...(data.categories.length>5?['其他分类']:[])].map(c=>`<span><i style="background:${c==='其他分类'?'#b0b9c7':colorOf(c)[0]}"></i>${esc(c)}</span>`).join('')}</div>`;
}
export function budgetScope(rows,period,value,bookId){const range={start:period==='year'?value+'-01-01':value+'-01',end:period==='year'?value+'-12-31':new Date(Date.UTC(Number(value.slice(0,4)),Number(value.slice(5)),0)).toISOString().slice(0,10)};const s=scopeSummary(rows,range,{bookId});return {...s,range};}
