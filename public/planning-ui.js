import {day} from './domain.js';
import {liquiditySummary,assetBridge,incomeSources,natureLabels} from './planning.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function liquidityPanel(rows,accountIds,fmt,summary=null){
 const s=liquiditySummary(rows,accountIds),accounts=rows.filter(r=>r.kind==='account'&&!r.deleted&&(!accountIds.length||accountIds.includes(r.id)));
 const cash=accounts.filter(r=>r.data.type!=='debt'&&(r.data.type!=='investment'||r.data.bookId==='alipay')).reduce((n,r)=>n+Math.round((r.data.balanceCents||0)*(r.data.fx||1)),0);
 return `<section class="card section-space account-summary"><div class="flow-metrics">${summary?`<div><span>所选账户收入</span><strong class="positive">${fmt(summary.income)}</strong></div><div><span>所选账户净支出</span><strong style="color:#bc713a">${fmt(summary.spend)}</strong></div><div><span>所选账户结余</span><strong>${fmt(summary.net)}</strong></div>`:''}<div><span>现金</span><strong>${fmt(cash)}</strong></div><div><span>投资持仓</span><strong>${fmt(s.datedValue+s.other)}</strong></div></div><div class="liquidity-baseline"><span>近三个月月均日常消费 <b>${fmt(Math.round(s.monthly))}</b></span><span>现金可覆盖 <b>${s.monthly?(cash/s.monthly).toFixed(1)+' 个月':'—'}</b></span></div></section>`;
}
export function incomePanel(tx,fmt){const entries=incomeSources(tx),max=Math.max(1,...entries.map(([,n])=>n));return `<section class="card section-space"><div class="card-heading"><h3>收入用途</h3></div><div class="funding-sources">${entries.map(([k,n])=>`<div class="funding-line"><span>${natureLabels[k]||esc(k)}</span><div class="bar"><i style="width:${n/max*100}%"></i></div><b>${fmt(n)}</b></div>`).join('')||'<div class="empty-chart">暂无收入记录</div>'}</div></section>`;}

export function bridgePanel(rows,range,fmt){
 const b=assetBridge(rows,range);
 const head='<div class="card-heading"><h3>资产变化对账</h3><button class="small" data-action="add-assetSnapshot">记录净资产快照</button></div>';
 const list=b.snapshots.map(s=>`<div class="snapshot-item"><span>${esc(s.date)}</span><b>${fmt(s.netWorthCents)}</b><button class="link small" data-edit="${esc(s.id)}">编辑</button></div>`).join('');
 if(!b.ready)return `<section class="card section-space bridge-panel">${head}<div class="empty-chart">${b.snapshots.length?'待补另一个日期的净资产快照':'暂无净资产快照'}</div><div class="snapshot-list">${list}</div></section>`;
 const parts=[['期初净资产',b.first.netWorthCents,'total'],['已录收入',b.income,'income'],['已录净支出',-b.spend,'expense'],['已确认投资损益',b.datedPnl,'pnl'],['待核对变动',b.unresolved,'pending'],['期末净资产',b.last.netWorthCents,'total']];
 let at=0;const bars=parts.map(([label,value,type],i)=>{const from=i===0||i===parts.length-1?0:at,to=from+value;at=to;return {label,value,type,from,to};});
 const lo=Math.min(0,...bars.flatMap(b=>[b.from,b.to])),hi=Math.max(1,...bars.flatMap(b=>[b.from,b.to])),scale=v=>20+(hi-v)/(hi-lo)*170;
 return `<section class="card section-space bridge-panel">${head}<div class="bridge-range">${esc(b.first.date)} — ${esc(b.last.date)}</div><div class="bridge-scroll"><svg class="bridge-chart" viewBox="0 0 780 250" role="img" aria-label="资产变化对账"><line x1="15" x2="765" y1="${scale(0)}" y2="${scale(0)}" stroke="#ccd4df"/>${bars.map((b,i)=>`<g class="bridge-${b.type}"><title>${esc(b.label)} ${esc(fmt(b.value))}</title><rect x="${25+i*128}" y="${Math.min(scale(b.from),scale(b.to))}" width="92" height="${Math.max(2,Math.abs(scale(b.to)-scale(b.from)))}" rx="4"/><text x="${71+i*128}" y="${Math.min(scale(b.from),scale(b.to))-7}" text-anchor="middle">${esc(fmt(b.value))}</text><text x="${71+i*128}" y="225" text-anchor="middle">${b.label}</text></g>`).join('')}</svg></div><details><summary>快照记录 · ${b.snapshots.length} 笔</summary><div class="snapshot-list">${list}</div></details></section>`;
}
