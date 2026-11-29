(() => {
  'use strict';
  const ns='http://www.w3.org/2000/svg',states=new Map();
  const selector='#header,#main,#sidebar,#sidebar .nav-item,#mobile-nav,#mobile-nav button,#header button,#header select,#main .card,#main .budget-usage-row,#main .balance-strip,#main .section-tabs,#main button:not(.link),#main select,#main input:not([type=checkbox]):not([type=radio]):not([type=range]),#main .summary-grid,#main .asset-summary,#main .review-queue-strip,#dialog select';
  const home=()=>!!document.body.dataset.page;
  let queued=false,painting=false;
  const schedule=()=>{if(queued)return;queued=true;let finished=false;const run=()=>{if(finished)return;finished=true;queued=false;clearTimeout(timer);paintAll();};const timer=setTimeout(run,80);requestAnimationFrame(run);};
  const resize=new ResizeObserver(schedule);
  const properties=['position','top','right','bottom','left','transition','border-color','background-color','background-image','background-size','background-position','background-repeat','box-shadow','border-radius'];
  const savedStyles=el=>Object.fromEntries(properties.map(k=>[k,[el.style.getPropertyValue(k),el.style.getPropertyPriority(k)]]));
  function restore(el,s){for(const [k,[v,p]] of Object.entries(s.inline)){if(v)el.style.setProperty(k,v,p);else el.style.removeProperty(k);}}
  function remove(el,s){el.classList.remove('ys-host','ys-control');s.frame?.remove();restore(el,s);resize.unobserve(el);states.delete(el);}
  const path=(w,h,r)=>FigmaSquircle.getSvgPath({width:Math.max(.01,w),height:Math.max(.01,h),cornerRadius:Math.max(0,Math.min(r,w/2,h/2)),cornerSmoothing:.6,preserveSmoothing:true});
  const xml=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
  function paint(el){
    let s=states.get(el);
    if(el.getBoundingClientRect().height>4096){if(s)remove(el,s);el.classList.add('ys-tall');return;}
    el.classList.remove('ys-tall');
    if(el.id==='main'&&matchMedia('(max-width:760px)').matches){if(s)remove(el,s);return;}
    if(!s){s={inline:savedStyles(el),transition:getComputedStyle(el).transition,control:el.matches('select,input')};states.set(el,s);resize.observe(el);}
    restore(el,s);el.style.setProperty('transition','none','important');el.classList.remove('ys-host','ys-control');
    const c=getComputedStyle(el),box=el.getBoundingClientRect(),sidebar=el.id==='sidebar',contentPanel=el.id==='main',headerPanel=el.id==='header',gutter=sidebar||contentPanel||headerPanel?8:0,w=box.width-gutter*2,h=box.height-gutter*2;
    if(w<=0||h<=0){if(s.frame)s.frame.style.display='none';return;}
    const background={color:c.backgroundColor,image:c.backgroundImage,size:c.backgroundSize,position:c.backgroundPosition,repeat:c.backgroundRepeat,origin:c.backgroundOrigin,clip:c.backgroundClip};
    if(sidebar)background.color=getComputedStyle(document.documentElement).getPropertyValue('--sidebar-bg').trim()||'#e7ebef';
    if(contentPanel)background.color=getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
    const sides=['Top','Right','Bottom','Left'].map(side=>({width:parseFloat(c['border'+side+'Width'])||0,color:c['border'+side+'Color']}));
    const hasBorder=contentPanel||sides.some(b=>b.width>0),clear=background.color==='rgba(0, 0, 0, 0)'&&background.image==='none';
    if(!hasBorder&&clear){remove(el,s);return;}
    const panel=el.matches('#sidebar,#mobile-nav,#main,#header'),card=el.matches('.card,.budget-usage-row,.balance-strip,.summary-grid,.asset-summary,.review-queue-strip'),date=s.control;
    const r=panel?26:card?22:date?Math.min(18,h*.38):Math.min(12,h*.32);
    const joinedTop=el.matches('.summary-grid')&&el.nextElementSibling?.matches('.asset-summary'),joinedBottom=el.matches('.asset-summary')&&el.previousElementSibling?.matches('.summary-grid');
    const outline=(a,b,c)=>joinedTop||joinedBottom?FigmaSquircle.getSvgPath({width:a,height:b,cornerRadius:c,cornerSmoothing:.6,preserveSmoothing:true,...(joinedTop?{bottomLeftCornerRadius:0,bottomRightCornerRadius:0}:{topLeftCornerRadius:0,topRightCornerRadius:0})}):path(a,b,c);
    const d=outline(w,h,r),sw=hasBorder?.9:0,inset=sw/2,edge=outline(w-sw,h-sw,r-inset);
    if(el.matches('.summary-grid'))el.style.borderRadius=joinedTop?`${r}px ${r}px 0 0`:r+'px';
    const shadow=!sidebar&&!contentPanel&&!headerPanel&&(panel||card)?'drop-shadow(0 2px 3px rgba(36,55,76,.025)) drop-shadow(0 7px 15px rgba(36,55,76,.035))':'none';
    if(s.control){
      if(background.image!=='none'){remove(el,s);return;}
      const stroke=sides.find(b=>b.width>0)?.color||'transparent';
      const arrow=el.matches('select:not([multiple])')?`<svg xmlns="${ns}" viewBox="0 0 12 8"><path d="M1 1.5L6 6.5L11 1.5" fill="none" stroke="${xml(c.color)}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`:null;
      const svg=`<svg xmlns="${ns}" viewBox="0 0 ${w} ${h}"><path d="${d}" fill="${xml(background.color)}"/><path d="${edge}" transform="translate(${inset} ${inset})" fill="none" stroke="${xml(stroke)}" stroke-width="${sw}"/></svg>`;
      el.classList.add('ys-control');el.style.setProperty('background-image',(arrow?`url("data:image/svg+xml,${encodeURIComponent(arrow)}"),`:'')+`url("data:image/svg+xml,${encodeURIComponent(svg)}")`,'important');
      el.style.setProperty('background-color','transparent','important');el.style.setProperty('background-size',arrow?'12px 8px,100% 100%':'100% 100%','important');el.style.setProperty('background-position',arrow?'right 12px center,center':'center','important');el.style.setProperty('background-repeat','no-repeat','important');el.style.setProperty('border-color','transparent','important');el.style.setProperty('border-radius',r+'px');
      return;
    }
    if(!s.frame){
      const frame=document.createElement('span');frame.className='ys-frame';frame.setAttribute('aria-hidden','true');
      const fill=document.createElement('span');fill.className='ys-fill';
      const svg=document.createElementNS(ns,'svg');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
      frame.append(fill,svg);s.frame=frame;s.fill=fill;s.svg=svg;el.prepend(frame);
    }
    if(s.frame.parentElement!==el)el.prepend(s.frame);
    if(c.position==='static'){Object.assign(el.style,{position:'relative',top:'auto',right:'auto',bottom:'auto',left:'auto'});}
    Object.assign(s.frame.style,{display:'block',left:(gutter-sides[3].width)+'px',top:(gutter-sides[0].width)+'px',width:w+'px',height:h+'px',filter:shadow});
    Object.assign(s.fill.style,{backgroundColor:background.color,backgroundImage:background.image,backgroundSize:background.size,backgroundPosition:background.position,backgroundRepeat:background.repeat,backgroundOrigin:background.origin,backgroundClip:background.clip,clipPath:`path('${d}')`,transition:s.transition});
    s.fill.style.setProperty('box-sizing','border-box');
    s.fill.style.setProperty('border-style','solid','important');
    s.fill.style.setProperty('border-color','transparent','important');
    s.fill.style.setProperty('border-width',sides.map(b=>b.width+'px').join(' '),'important');
    s.svg.setAttribute('viewBox',`0 0 ${w} ${h}`);
    // Each original border hue remains on its own side, including budget status accents.
    const colors=contentPanel||headerPanel?Array(4).fill('rgb(216, 222, 231)'):sidebar?Array(4).fill(sides.find(b=>b.width>0)?.color||'transparent'):sides.map(b=>b.width?b.color:'transparent');
    const uniform=colors.every(v=>v===colors[0]);
    s.svg.innerHTML=uniform?`<path d="${edge}" transform="translate(${inset} ${inset})" fill="none" stroke="${xml(colors[0])}" stroke-width="${sw}"/>`:
      colors.map((color,i)=>{const cuts=[`M0 0H${w}L${w/2} ${h/2}Z`,`M${w} 0V${h}L${w/2} ${h/2}Z`,`M${w} ${h}H0L${w/2} ${h/2}Z`,`M0 ${h}V0L${w/2} ${h/2}Z`];return `<svg x="0" y="0" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><clipPath id="edge-${s.uid||(s.uid='s'+Math.random().toString(36).slice(2))}-${i}"><path d="${cuts[i]}"/></clipPath></defs><path d="${edge}" transform="translate(${inset} ${inset})" fill="none" stroke="${xml(color)}" stroke-width="${sw}" clip-path="url(#edge-${s.uid}-${i})"/></svg>`;}).join('');
    el.classList.add('ys-host');
  }
  function paintAll(){if(painting)return;painting=true;try{
    const enabled=home();
    for(const [el,s] of states)if(!enabled||!el.isConnected)remove(el,s);
    if(enabled)document.querySelectorAll(selector).forEach(paint);
  }finally{painting=false;window.dispatchEvent(new Event('youshu:surfaces'));}}
  const strip=s=>(s||'').split(/\s+/).filter(c=>c&&!['ys-host','ys-control','ys-tall'].includes(c)).join(' ');
  new MutationObserver(records=>{
    if(records.some(m=>{
      if(m.target.closest?.('.ys-frame,.glass-material'))return false;
      if(m.type==='attributes')return m.attributeName!=='class'||strip(m.oldValue)!==strip(m.target.getAttribute('class'));
      return [...m.addedNodes,...m.removedNodes].some(n=>!(n.nodeType===1&&n.classList.contains('ys-frame')));
    }))schedule();
  }).observe(document.body,{subtree:true,childList:true,attributes:true,attributeOldValue:true,attributeFilter:['class','disabled','aria-pressed','data-page']});
  for(const type of ['pointerover','pointerout','pointerdown','pointerup','pointercancel','focusin','focusout','change'])document.addEventListener(type,e=>{const el=e.target.closest?.('button,select,input');if(el&&states.has(el))requestAnimationFrame(()=>{if(el.isConnected)paint(el);});},true);
  window.addEventListener('resize',schedule);
  document.fonts?.ready.then(schedule);
  schedule();
})();
