import {active,base} from './domain.js';
import {computeOffsets,offsetFingerprint} from './offsets.js';
import {reviewReason,spendingRows} from './planning.js';

let cachedKey='', cached;
// Derived views never replace or persist source records.
export function accounting(rows) {
  const configs=active(rows,'offsetConfig');
  const config=configs.find(c=>c.id==='transfer_offset_config')||{};
  const key=offsetFingerprint(rows)+JSON.stringify(configs);
  if(key===cachedKey&&cached){return {...cached,rows:[...rows.filter(r=>r.kind!=='transaction'),...cached.transactions]};}
  const result=computeOffsets(rows,config),pending=new Map();
  for(const t of result.netSources)pending.set(t.id,t);
  for(const t of result.heldTransfers||[])pending.set(t.id,t);
  const transactions=result.projected.filter(r=>{
    if(['expense','refund'].includes(r.data.type)&&reviewReason(r.data)){
      pending.set(r.id,{...r.data,remainingCents:base(r.data)});return false;
    }
    return true;
  });
  cachedKey=key;cached={transactions,result,pending:[...pending.values()]};
  return {...cached,rows:[...rows.filter(r=>r.kind!=='transaction'),...transactions]};
}
export function accountingRows(rows,basis='net',scope='all') {
  return spendingRows(basis==='raw'?rows:accounting(rows).rows,scope);
}
export function accountingBasis(basis='net') {
  return basis==='raw'?'原始收付；支出扣除区间内退款，保留实际到账日期。':'个人净消费；关联退款及 AA 返款归原消费月份，生活费按覆盖月份，待核用途单列。';
}
