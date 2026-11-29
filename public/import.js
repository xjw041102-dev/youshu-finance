import {cents,day,validDate,bookOf} from './domain.js';
export function parseCSV(text){const rows=[];let row=[],cell='',quote=false;text=text.replace(/^\uFEFF/,'');for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quote&&text[i+1]==='"'){cell+='"';i++;}else quote=!quote;}else if((c===','||c==='\t')&&!quote){row.push(cell);cell='';}else if((c==='\n'||c==='\r')&&!quote){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(x=>x.trim()))rows.push(row);row=[];cell='';}else cell+=c;}row.push(cell);if(row.some(x=>x.trim()))rows.push(row);if(quote)throw Error('CSV引号未闭合，请重新导出文件');return rows;}
const clean=s=>String(s??'').trim().replace(/^[="']+|["']+$/g,'');
const normalize=s=>clean(s).replace(/[（）()\s]/g,'');
export function rowsToTransactions(rows){
 let hi=rows.findIndex(r=>r.some(c=>/^(交易时间|交易创建时间|创建时间|时间|日期|date)$/i.test(normalize(c)))&&r.some(c=>/^(金额元|金额|交易金额|amount)$/i.test(normalize(c))));if(hi<0)throw Error('未找到日期和金额列。支持微信/支付宝账单或下载的模板');
 const hs=rows[hi].map(normalize);const col=(names)=>hs.findIndex(h=>names.some(n=>typeof n==='string'?n===h:n.test(h)));
 const fields={book:col(['账本',/^bookId$/i]),currency:col(['币种',/^currency$/i]),fx:col(['汇率',/^fx$/i]),date:col(['交易时间','交易创建时间','创建时间','时间','日期',/^date$/i]),amount:col(['金额元','金额','交易金额',/^amount$/i]),type:col(['收/支','收支','收支类型','类型',/^type$/i]),merchant:col(['交易对方','商户','商户名称','对方名称',/^merchant$/i]),note:col(['商品','商品名称','备注','交易备注',/^note$/i]),category:col(['分类','交易分类',/^category$/i]),id:col(['交易单号','交易订单号','支付宝交易号','订单号',/^externalId$/i]),status:col(['当前状态','交易状态']),payment:col(['支付方式','收/付款方式','付款方式']),tradeType:col(['交易类型'])};
 const out=[];for(let i=hi+1;i<rows.length;i++){const r=rows[i],get=k=>fields[k]<0?'':clean(r[fields[k]]);if(!get('date')&&!get('amount'))continue;
 const issues=[];let date=r[fields.date] instanceof Date?r[fields.date].toISOString().slice(0,10):get('date').replace(/\//g,'-').slice(0,10);if(!validDate(date)){issues.push('日期缺失或无效');date='';}
 let amountCents=0;try{amountCents=Math.abs(cents(get('amount').replace(/[¥￥,\s]/g,'')));if(!amountCents)issues.push('金额为零');}catch{issues.push('金额无法识别');}
 let type=({'支出':'expense','收入':'income','转账':'transfer','退款':'refund','expense':'expense','income':'income','transfer':'transfer','refund':'refund'})[get('type')];
 const merchant=get('merchant')||get('note')||'未命名交易',note=get('note'),status=get('status'),tradeType=get('tradeType');
 if(/退款/.test(tradeType+' '+merchant+' '+note)&&type==='income')type='refund';
 if(/不计收支|不计入收支|其他/.test(get('type'))){type='transfer';issues.push('请确认是否为转账/还款');}
 if(!type){type='expense';issues.push('请确认收支方向');}
 if(/关闭|失败|撤销|未支付/.test(status))issues.push('交易状态为'+status);
 if(/退款/.test(status)&&type==='expense')issues.push('原交易涉及退款，请核对退款是否另有记录');
 const currency=get('currency')||'CNY';const fx=currency==='CNY'?1:Number(get('fx'));if(!['CNY','USD','HKD','EUR','JPY','GBP'].includes(currency)||!Number.isFinite(fx)||fx<=0)issues.push('币种或汇率缺失，请使用人民币账单或带正确汇率的模板');
 const bookId=({'微信':'wechat','支付宝':'alipay','其他 / 未分账本':'unassigned'})[get('book')]||get('book')||'';
 out.push({bookId,date,type,amountCents,currency,fx,merchant,note,originalCategory:get('category'),category:classifyCategory(merchant+' '+note,type,get('category')),externalId:get('id'),source:'文件导入',paymentHint:get('payment'),issues,line:i+1,selected:issues.length===0});
 }if(!out.length)throw Error('没有找到可导入交易');return out;
}
export function classifyCategory(text,type,original=''){if(type!=='income'&&/华住会/.test(text))return '酒店';return original||suggestCategory(text,type);}
export function suggestCategory(text,type){if(type!=='income'&&/华住会/.test(text))return '酒店';if(type==='income')return /生日红包|父母额外/.test(text)?'bonus': /工资/.test(text)?'工资':/生活费/.test(text)?'生活费':'其他收入';const map=[['餐饮',/餐|饭|咖啡|奶茶|食堂|饿了么/],['交通',/地铁|公交|滴滴|打车|铁路|车票/],['购物',/淘宝|京东|拼多多|商场/],['学习',/书店|课程|学费|教材/],['健康',/医院|药|医疗/],['订阅',/订阅|会员|OpenAI|Claude|ChatGPT/i]];return map.find(([,re])=>re.test(text))?.[0]||'其他';}
export function signature(t){return [bookOf(t),t.date,t.type,t.amountCents,t.currency,t.merchant||''].join('|');}
export function markDuplicates(candidates,existing){const ids=new Set(existing.filter(t=>t.externalId).map(t=>bookOf(t)+':'+t.externalId)),sigs=new Set(existing.map(signature));return candidates.map(t=>{const duplicate=t.externalId?ids.has(bookOf(t)+':'+t.externalId):sigs.has(signature(t));if(t.externalId)ids.add(bookOf(t)+':'+t.externalId);sigs.add(signature(t));return {...t,duplicate,selected:t.selected&&!duplicate,issues:[...t.issues,...(duplicate?['疑似重复，请核对']:[])]};});}
export function ocrCandidates(frames,year){
 const out=[];for(const frame of frames){let date='';const lines=frame.lines||[];for(let i=0;i<lines.length;i++){const item=lines[i],text=item.text;const full=text.match(/(20\d{2})[年\-/](\d{1,2})[月\-/](\d{1,2})/),partial=text.match(/(\d{1,2})月(\d{1,2})日/);if(full)date=`${full[1]}-${full[2].padStart(2,'0')}-${full[3].padStart(2,'0')}`;else if(partial)date=`${year}-${partial[1].padStart(2,'0')}-${partial[2].padStart(2,'0')}`;
 const match=text.match(/(?:^|\s)([+\-−])\s*[¥￥]?\s*(\d+(?:,\d{3})*\.\d{2})(?:\s|$)/);if(!match)continue;
 const near=lines.filter(l=>Math.abs(l.y-item.y)<0.035&&l.x<item.x&&!/[+\-−]\s*\d+\.\d{2}/.test(l.text)).sort((a,b)=>a.x-b.x).map(l=>l.text).join(' ');
 let merchant=near||text.replace(match[0],'').trim()||lines[Math.max(0,i-1)]?.text||'待确认商户';const type=match[1]==='+'?'income':'expense';
 const amountCents=cents(match[2].replaceAll(',',''));out.push({date:validDate(date)?date:'',merchant,type,amountCents,currency:'CNY',fx:1,category:suggestCategory(merchant,type),note:'录屏识别，请核对原画面；位置 '+(frame.time??0)+'秒',source:'录屏识别',externalId:'',issues:['请核对日期、商户、金额及重复记录'],selected:false});
 }}return out;
}
