import {validate,bookOf,LEDGER_START} from './domain.js';
export function overlay(rows,pending){const map=new Map(rows.map(r=>[r.id,r]));for(const op of pending)map.set(op.id,{id:op.id,kind:op.kind,data:op.data,deleted:!!op.deleted,version:op.baseVersion+1,local:true});return [...map.values()];}
export async function prepareImport(candidates,records,accountId,bookId){
 const batchId=crypto.randomUUID(),items=[],seen=new Set(records.filter(r=>!r.deleted).map(r=>r.id));
 for(const c of candidates.filter(c=>c.selected&&c.date>=LEDGER_START)){
  const {selected,duplicate,issues,line,paymentHint,...data}=c;data.accountId=accountId;if(bookId!==undefined)data.bookId=bookId;data.batchId=batchId;validate('transaction',data);
  let id=crypto.randomUUID();
  if(data.externalId){const h=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(bookOf(data)+':'+data.externalId));id='import_'+[...new Uint8Array(h)].map(b=>b.toString(16).padStart(2,'0')).join('');if(seen.has(id)||records.some(r=>!r.deleted&&r.kind==='transaction'&&r.data.externalId===data.externalId&&bookOf(r.data)===bookOf(data)))continue;}
  seen.add(id);items.push({id,kind:'transaction',data,baseVersion:records.find(r=>r.id===id)?.version||0,opId:crypto.randomUUID(),deleted:false});
 }
 return items;
}
// Serialize read-modify-write across same-origin tabs and windows, not only this page.
export function createLedgerLock({locks,read,hydrate}){
 return fn=>locks.request('youshu-finance-ledger',async()=>{const cached=await read();if(cached)hydrate(cached);return fn();});
}

// Reconcile a stale conflict notice only when the cloud contains identical data,
// or when this record's version has not changed (e.g. a sibling batch conflicted).
export function reconcilePending(rows,pending){
 const stable=v=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x),map=new Map(rows.map(r=>[r.id,r]));
 return pending.flatMap(op=>{if(!op.conflict)return [op];const remote=map.get(op.id);
  if(remote&&remote.kind===op.kind&&!!remote.deleted===!!op.deleted&&stable(remote.data)===stable(op.data))return [];
  if((remote?.version||0)===op.baseVersion&&(!remote||remote.kind===op.kind)){const clean={...op};delete clean.conflict;delete clean.remote;return [clean];}
  return [{...op,remote}];
 });
}
