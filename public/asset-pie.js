import {palette} from './funding.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const positive=node=>(node.children||[]).filter(c=>Number.isFinite(c.value)&&c.value>0);

export function piePair(root,steps=[]){
 let selected=null,parent=root;const valid=[];
 for(const name of steps){const next=positive(selected||root).find(c=>c.name===name);if(!next||!positive(next).length)break;parent=selected||root;selected=next;valid.push(name);}
 const items=positive(parent),total=items.reduce((s,c)=>s+c.value,0);
 const index=items.indexOf(selected),before=items.slice(0,index).reduce((s,c)=>s+c.value,0);
 const start=selected&&total?-(before+selected.value/2)/total*Math.PI*2:-Math.PI/2;
 return {parent,selected,valid,items,total,start,children:selected?positive(selected):[]};
}

function wedges(items,cx,cy,r,start,total,attrs,selected,fmt){
 let angle=start;
 const smallLabels=[];
 const sectors=items.map((c,i)=>{
  const size=c.value/total*Math.PI*2,from=angle;angle+=size;
  const point=a=>`${cx+r*Math.cos(a)} ${cy+r*Math.sin(a)}`;
  const d=size>=2*Math.PI-1e-9?`M${cx-r} ${cy} A${r} ${r} 0 1 1 ${cx+r} ${cy} A${r} ${r} 0 1 1 ${cx-r} ${cy} Z`:`M${cx} ${cy} L${point(from)} A${r} ${r} 0 ${size>Math.PI?1:0} 1 ${point(angle)} Z`;
  const mid=(from+angle)/2,pct=c.value/total*100;
  if(pct<5)smallLabels.push({name:c.name,x:cx+r*Math.cos(mid),y:cy+r*Math.sin(mid),side:Math.cos(mid)<0?-1:1});
  const label=pct>=5?`<text class="pie-direct" pointer-events="none" x="${cx+r*.61*Math.cos(mid)}" y="${cy+r*.61*Math.sin(mid)}" text-anchor="middle">${esc(c.name.length>9?c.name.slice(0,8)+'…':c.name)}<tspan x="${cx+r*.61*Math.cos(mid)}" dy="1.18em">${pct.toFixed(1)}%</tspan></text>`:'';
  return `<path d="${d}" fill="${esc(c.color||palette[i%palette.length])}" class="pie-sector ${selected===c?'is-selected':selected?'is-muted':''}" ${attrs(c)} data-chart-tip="${esc(c.name)} · ${pct.toFixed(1)}% · ${esc(fmt(c.value))}"></path>${label}`;
 }).join('');
 const callouts=[];
 for(const side of [-1,1]){
  const group=smallLabels.filter(l=>l.side===side).sort((a,b)=>a.y-b.y);
  let last=cy-r-16;
  group.forEach((l,i)=>{
   const y=Math.min(cy+r+9-(group.length-i-1)*14,Math.max(l.y,last+14));last=y;
   const x=cx+side*(r+13);
   callouts.push(`<g pointer-events="none"><path d="M${l.x} ${l.y} L${x} ${y}" fill="none" stroke="#778493"/><text x="${x+side*2}" y="${y+3}" text-anchor="${side<0?'end':'start'}" class="pie-callout">${esc(l.name.length>8?l.name.slice(0,7)+'…':l.name)}</text></g>`);
  });
 }
 return sectors+callouts.join('');
}

export function visibleAssetTree(node){
 const children=(node.children||[]).map(visibleAssetTree).filter(Boolean);
 if((node.children||[]).length)return children.length?{...node,children,value:children.reduce((n,c)=>n+c.value,0)}:null;
 return node.value>=100?node:null;
}
export function assetPie(root,steps,fmt,isHome=false){
 const originalTotal=root.value;
 root=visibleAssetTree(root)||{...root,children:[]};
 const p=piePair(root,steps);if(!p.total)return `<div class="empty-chart">${originalTotal>0?esc(fmt(originalTotal)):'暂无已知资产'}</div>`;
 const attr=(c,base,total)=>{
  const interactive=positive(c).length||c.id;
  return `data-wedge="${esc(JSON.stringify([...base,c.name]))}" aria-label="${esc(c.name)} ${esc(fmt(c.value))} ${(c.value/total*100).toFixed(1)}%" ${interactive?`data-ring-path="${esc(JSON.stringify([...base,c.name]))}" data-ring-home="${isHome}" data-ring-leaf="${positive(c).length?'':esc(c.id||'')}" data-ring-kind="${esc(c.kind||'')}" role="button" tabindex="0"`:''}`;
 };
 const parentPath=p.selected?p.valid.slice(0,-1):p.valid;
 const legend=(items,base,total)=>`<div class="asset-ring-legend">${items.map((c,i)=>`<button type="button" ${attr(c,base,total)} class="${p.selected===c?'selected':''}"><i style="background:${esc(c.color||palette[i%palette.length])}"></i><span>${esc(c.name)}</span><b>${(c.value/total*100).toFixed(1)}%</b><small>${esc(fmt(c.value))}${positive(c).length?' ›':''}</small></button>`).join('')}</div>`;
 const cx=p.selected?170:320,cy=150,r=118,childX=490,childR=84;
 let links='';
 if(p.selected){
  const half=Math.min(Math.PI/2,p.selected.value/p.total*Math.PI);
  links=[-1,1].map(sign=>{
   const x=cx+r*Math.cos(half),y=cy+sign*r*Math.sin(half),dx=x-childX,dy=y-cy,d=Math.hypot(dx,dy);
   const angle=Math.atan2(dy,dx)-sign*Math.acos(childR/d);
   return `<line x1="${x}" y1="${y}" x2="${childX+childR*Math.cos(angle)}" y2="${cy+childR*Math.sin(angle)}"/>`;
  }).join('');
 }
 const nav=p.valid.length?`<button type="button" class="link small" data-funding="ring-back" data-home="${isHome}">← 返回上一级</button>`:'';
 return `<div class="ring-breadcrumb">${nav}<span>${esc([root.name,...p.valid].join(' / '))}</span></div><div class="asset-pie-pair ${p.selected?'expanded':''}"><svg class="asset-pie-canvas" viewBox="0 0 660 310" aria-label="${esc(p.parent.name)}${p.selected?'与'+esc(p.selected.name)+'细分':''}"><g class="pie-links" aria-hidden="true">${links}</g>${wedges(p.items,cx,cy,r,p.start,p.total,c=>attr(c,parentPath,p.total),p.selected,fmt)}${p.selected?wedges(p.children,childX,cy,childR,-Math.PI/2,p.selected.value,c=>attr(c,p.valid,p.selected.value),null,fmt):''}</svg><div class="pie-legends"><section><div class="pie-heading"><strong>${esc(p.parent.name)}</strong><b>${esc(fmt(p.parent===root&&Number.isFinite(originalTotal)?originalTotal:p.total))}</b></div>${legend(p.items,parentPath,p.total)}</section>${p.selected?`<section><div class="pie-heading"><strong>${esc(p.selected.name)}</strong><b>${esc(fmt(p.selected.value))}</b></div>${legend(p.children,p.valid,p.selected.value)}</section>`:''}</div></div>`;
}
