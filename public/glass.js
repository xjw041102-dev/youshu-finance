(()=>{
 const surfaces=new Map();let queued=false;
 function refresh(){
  queued=false;const on=!!document.body.dataset.page;
  for(const [el,s] of surfaces){if(!on||!el.isConnected){s.dispose();s.node.remove();el.classList.remove('has-glass');surfaces.delete(el);}}
  if(!on)return;
  for(const el of document.querySelectorAll('#header,#sidebar')){
   const frame=el.querySelector(':scope>.ys-frame');if(!frame)continue;
   const rect=el.getBoundingClientRect();if(!rect.width||!rect.height){const s=surfaces.get(el);if(s)s.node.style.display='none';continue;}
   let s=surfaces.get(el);
   if(!s){const node=document.createElement('div');node.className='glass-material';node.setAttribute('aria-hidden','true');el.prepend(node);s={node,dispose:()=>{}};surfaces.set(el,s);
    Object.assign(node.style,{left:frame.style.left,top:frame.style.top,width:frame.style.width,height:frame.style.height});
    node.classList.add('glass-surface');LiquidGlass.refract(node,{strength:22,bezel:18,blur:3,chroma:.12});s.dispose=()=>LiquidGlass.detach(node);
   }
   if(s.node.parentElement!==el)el.prepend(s.node);
   Object.assign(s.node.style,{display:'block',left:frame.style.left,top:frame.style.top,width:frame.style.width,height:frame.style.height});
   el.classList.add('has-glass');
  }
 }
 function schedule(){if(queued)return;queued=true;let finished=false;const run=()=>{if(finished)return;finished=true;clearTimeout(timer);refresh();};const timer=setTimeout(run,80);requestAnimationFrame(run);}
 window.addEventListener('youshu:surfaces',schedule);window.addEventListener('resize',schedule);schedule();
})();