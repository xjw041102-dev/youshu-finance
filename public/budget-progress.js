export function budgetProgress(used, planned) {
  const ratio = planned > 0 ? used / planned : null;
  const state = used > planned ? 'over' : planned <= 0 ? 'unset' : used >= planned * .8 ? 'watch' : 'healthy';
  return {state, label: {over:'超支',watch:'关注',healthy:'健康',unset:'未设预算'}[state],
    percent: ratio === null ? null : Math.round(ratio * 1000) / 10,
    width: ratio === null ? (used > 0 ? 100 : 0) : Math.max(0, Math.min(100, ratio * 100)),
    remaining: planned - used};
}

export function budgetGroupProgress(items) {
  const total = budgetProgress(items.reduce((n,b)=>n+b.used,0),items.reduce((n,b)=>n+b.amountCents,0));
  const states = items.map(b=>budgetProgress(b.used,b.amountCents).state);
  const over = states.filter(s=>s==='over').length, watch = states.filter(s=>s==='watch').length;
  if (over) return {...total,state:'over',label:over+' 项超支'};
  if (watch) return {...total,state:'watch',label:watch+' 项关注'};
  return total;
}
