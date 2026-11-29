import {fundingGuard,revisionCheck} from './funding-store.mjs';
import {validate,validateLedgerDate} from '../public/domain.js';
import {unpack,canonical} from './store.mjs';
export async function commitBatch(db,operations){
 if(!Array.isArray(operations)||!operations.length||operations.length>10000)throw Error('操作批次数量不正确');
 const ids=new Set(),opIds=new Set(),items=operations.map(op=>{
  if(!['transaction','importBatch','account','investment','assetSnapshot','goal','goalFunding','fundingPlan','allocationPlan','budget','recurring','offsetConfig','preferences'].includes(op.kind)||!/^[-a-zA-Z0-9_:]{1,160}$/.test(op.id||'')||!/^[-a-zA-Z0-9_:]{1,160}$/.test(op.opId||'')||!Number.isInteger(op.baseVersion)||op.baseVersion<0||ids.has(op.id)||opIds.has(op.opId))throw Error('操作批次格式不正确');
  if(op.kind==='account'&&op.deleted)throw Error('请单独处理账户删除及关联记录');
  ids.add(op.id);opIds.add(op.opId);validate(op.kind,op.data);validateLedgerDate(op);
  return {id:op.id,kind:op.kind,data:JSON.stringify(op.data),baseVersion:op.baseVersion,opId:op.opId,deleted:op.deleted?1:0};
 });
 // Backups serialize object keys in sorted order; retries must compare values, not key order.
 for(let offset=0;offset<items.length;offset+=250){
  const part=items.slice(offset,offset+250),done=(await db.prepare('SELECT op_id,record_id,kind,data,deleted FROM history WHERE op_id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(part.map(o=>o.opId))).all()).results,map=new Map(done.map(r=>[r.op_id,r]));
  for(const item of part){const old=map.get(item.opId);if(old&&old.record_id===item.id&&old.kind===item.kind&&old.deleted===item.deleted&&canonical(JSON.parse(old.data))===canonical(JSON.parse(item.data)))item.data=old.data;}
 }
 const statements=[],date=new Date().toISOString(),chunks=[];
 const fundingRevision=await fundingGuard(db,operations);if(fundingRevision!==null)statements.push(revisionCheck(db,fundingRevision));
 const budgetItems=items.filter(o=>o.kind==='budget'&&!o.deleted);
 if(budgetItems.length){
  if(fundingRevision===null){const r=await db.prepare('SELECT COALESCE(MAX(seq),0) revision FROM history').first();statements.push(revisionCheck(db,r.revision));}
  const after=new Map((await db.prepare("SELECT id,data FROM records WHERE kind='budget' AND deleted=0").all()).results.map(r=>[r.id,JSON.parse(r.data)]));
  for(const op of operations.filter(o=>o.kind==='budget')){if(op.deleted)after.delete(op.id);else after.set(op.id,op.data);}
  const keys=new Set();for(const b of after.values()){const k=JSON.stringify([b.period||'month',b.period==='year'?b.year:b.month,b.category,b.bookId||'']);if(keys.has(k))throw Error('该期间和分类已有预算');keys.add(k);}
 }
 const accounts=JSON.stringify(items.filter(o=>o.kind==='account'));
 for(let i=0;i<items.length;i+=250)chunks.push(JSON.stringify(items.slice(i,i+250)));
 for(const chunk of chunks){
  // A failed guard raises inside the same SQLite transaction, rolling back the whole import.
  statements.push(db.prepare(`WITH changed_accounts AS (
   SELECT json_extract(value,'$.id') id,json_extract(value,'$.data') data FROM json_each(?)
  ), available_accounts AS (
   SELECT id,data FROM changed_accounts UNION ALL
   SELECT id,data FROM records WHERE kind='account' AND deleted=0 AND id NOT IN (SELECT id FROM changed_accounts)
  ) SELECT CASE WHEN EXISTS(
   SELECT 1 FROM json_each(?) o LEFT JOIN records r ON r.id=json_extract(o.value,'$.id') LEFT JOIN history h ON h.op_id=json_extract(o.value,'$.opId')
   WHERE (h.op_id IS NOT NULL AND (h.record_id<>json_extract(o.value,'$.id') OR h.kind<>json_extract(o.value,'$.kind') OR h.data<>json_extract(o.value,'$.data') OR h.deleted<>json_extract(o.value,'$.deleted')))
   OR (h.op_id IS NULL AND ((r.id IS NULL AND json_extract(o.value,'$.baseVersion')<>0) OR (r.id IS NOT NULL AND (r.version<>json_extract(o.value,'$.baseVersion') OR r.kind<>json_extract(o.value,'$.kind')))))
   OR (json_extract(o.value,'$.deleted')=0 AND json_extract(o.value,'$.kind') IN ('transaction','investment','recurring') AND EXISTS(
    SELECT 1 FROM json_each(json_array(json_extract(json_extract(o.value,'$.data'),'$.accountId'),json_extract(json_extract(o.value,'$.data'),'$.toAccountId'))) a
    WHERE a.value IS NOT NULL AND a.value<>'' AND NOT EXISTS(SELECT 1 FROM available_accounts ar WHERE ar.id=a.value AND (json_extract(o.value,'$.kind')<>'investment' OR json_extract(ar.data,'$.type')='investment'))))
   OR (json_extract(o.value,'$.kind')='account' AND json_extract(json_extract(o.value,'$.data'),'$.type')<>'investment' AND EXISTS(
    SELECT 1 FROM records ir WHERE ir.kind='investment' AND ir.deleted=0 AND json_extract(ir.data,'$.accountId')=json_extract(o.value,'$.id')))
  ) THEN json('batch conflict') ELSE 1 END AS valid`).bind(accounts,chunk));
 }
 for(const chunk of chunks){
  statements.push(db.prepare(`INSERT INTO records(id,kind,data,version,deleted,op_id,updated_at)
   SELECT json_extract(value,'$.id'),json_extract(value,'$.kind'),json_extract(value,'$.data'),json_extract(value,'$.baseVersion')+1,json_extract(value,'$.deleted'),json_extract(value,'$.opId'),? FROM json_each(?)
   WHERE NOT EXISTS(SELECT 1 FROM history h WHERE h.op_id=json_extract(value,'$.opId'))
   ON CONFLICT(id) DO UPDATE SET data=excluded.data,version=excluded.version,deleted=excluded.deleted,op_id=excluded.op_id,updated_at=excluded.updated_at`).bind(date,chunk));
  statements.push(db.prepare(`INSERT OR IGNORE INTO history(op_id,record_id,kind,data,version,deleted,updated_at) SELECT r.op_id,r.id,r.kind,r.data,r.version,r.deleted,r.updated_at FROM json_each(?) o JOIN records r ON r.id=json_extract(o.value,'$.id') AND r.op_id=json_extract(o.value,'$.opId')`).bind(chunk));
 }
 for(const chunk of chunks)statements.push(db.prepare(`SELECT r.* FROM json_each(?) o JOIN records r ON r.id=json_extract(o.value,'$.id')`).bind(chunk));
 try{const result=await db.batch(statements);return {ok:true,records:result.slice(-chunks.length).flatMap(r=>r.results.map(unpack))};}
 catch(e){if(/malformed JSON|batch conflict/.test(e.message))return {ok:false,conflict:true};throw e;}
}
