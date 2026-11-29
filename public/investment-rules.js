export const targets=[];
export function configureTargets(rows){const config=rows.find(r=>!r.deleted&&r.kind==='preferences'&&r.id==='public_preferences');targets.splice(0,targets.length,...(config?.data?.targets||[]));}
export const fundCode=p=>/^F\d{6}$/.test(p.symbol||'')?p.symbol.slice(1):null;
export function quoteSymbol(p){const s=(p.symbol||'').trim().toUpperCase();if(/^F\d{6}$/.test(s))return s;if(/^\d{6}$/.test(s))return s+(/^[0123]/.test(s)?'.SZ':'.SS');return /^(?:[A-Z][A-Z0-9.-]{0,12}|[0-9]{6}\.(?:SS|SZ))$/.test(s)?s:'';}
export function targetOf(p){
 const sym=quoteSymbol(p),t=targets.find(x=>x.symbol===sym);if(t)return t;
 const n=p.name||'';
 return targets.find(t=>({'SPY':/标普\s*500|S&P\s*500/i,'QQQ':/纳斯达克\s*100|纳指\s*100/,'510300.SS':/沪深\s*300/,'518880.SS':/黄金/,'BTC-USD':/比特币|Bitcoin/i,'511010.SS':/中国国债|上证.*国债/,'SGOV':/美国.*(短期|超短)国债/,'IEF':/美国.*(中期|中长期|长期)国债/})[t.symbol]?.test(n));
}
export const holdingTags=['美元债券','人民币债券','美元股指','人民币股指','黄金','美元固收','人民币固收','其他'];
export function mixedFundExposure(p){
 if(/偏债/.test(p.subtype||''))return 'bond';
 if(/偏股/.test(p.subtype||''))return 'equity';
 return null;
}
export function holdingTag(p){
 if(holdingTags.includes(p.holdingTag))return p.holdingTag;
 const target=targetOf(p);if(target)return target.tag;
 const usd=p.currency==='USD'||/美元|美股|纳指|标普/.test(p.name||'');
 if(p.exposure==='gold')return '黄金';
 if(/新客乐享|逆回购|同业存单|固收|理财产品/.test(p.name+' '+p.assetClass))return usd?'美元固收':'人民币固收';
 const exposure=mixedFundExposure(p)||p.exposure;
 if(exposure==='bond')return usd?'美元债券':'人民币债券';
 if(exposure==='equity'||p.assetClass==='股票')return usd?'美元股指':'人民币股指';
 return '其他';
}
export function sourceUrl(symbol){
 return /^F\d{6}$/.test(symbol)?'https://fund.eastmoney.com/'+symbol.slice(1)+'.html':'https://finance.yahoo.com/quote/'+encodeURIComponent(symbol)+'/history/';
}
