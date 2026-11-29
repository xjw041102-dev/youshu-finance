import {fundingGuard} from './funding-store.mjs';
import {createHash} from 'node:crypto';
import {validate,validateLedgerDate} from '../public/domain.js';
export const canonical=v=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
export const hash=s=>createHash('sha256').update(s).digest('hex');
export const unpack=r=>r?{id:r.id,kind:r.kind,data:JSON.parse(r.data),version:r.version,deleted:!!r.deleted,updatedAt:r.updated_at}:null;
async function readRows(db,table){
 const key=table==='history'?'seq':'id',rows=[];let after=table==='history'?0:'';
 const filter=table==='runtime'?" AND id NOT GLOB 'investment_quote:*'":"";
 while(true){const page=(await db.prepare(`SELECT * FROM ${table} WHERE ${key}>?${filter} ORDER BY ${key} LIMIT 500`).bind(after).all()).results;rows.push(...page);if(page.length<500)return rows;after=page.at(-1)[key];}
}
export async function list(db){return (await readRows(db,'records')).map(unpack).sort((a,b)=>a.updatedAt.localeCompare(b.updatedAt)||a.id.localeCompare(b.id));}
export async function commit(db,op){
 if(!op||!/^[-a-zA-Z0-9_:]{1,160}$/.test(op.id||'')||!/^[-a-zA-Z0-9_:]{1,160}$/.test(op.opId||'')||!Number.isInteger(op.baseVersion)||op.baseVersion<0)throw Error('操作格式不正确');
 const done=await db.prepare('SELECT * FROM history WHERE op_id=?').bind(op.opId).first();
 // A payment book has a persistent default account; both apps use this path.
 if((!done||JSON.parse(done.data).accountId)&&op.kind==='transaction'&&!op.data?.accountId&&op.data?.toAccountId!=='account_'+op.data?.bookId&&['wechat','alipay'].includes(op.data?.bookId)){
  const accountId='account_'+op.data.bookId;
  const a=await db.prepare("SELECT id FROM records WHERE id=? AND kind='account' AND deleted=0").bind(accountId).first();
  if(a)op={...op,data:{...op.data,accountId}};
 }
 validate(op.kind,op.data);if(!done)validateLedgerDate(op);

 if(done){if(done.record_id!==op.id||done.kind!==op.kind||canonical(JSON.parse(done.data))!==canonical(op.data)||!!done.deleted!==!!op.deleted)throw Error('操作编号已被不同内容使用');return {ok:true,replayed:true,record:unpack(await db.prepare('SELECT * FROM records WHERE id=?').bind(op.id).first())};}
 const fundingRevision=await fundingGuard(db,[op]);
 const refs=op.deleted?[]:op.kind==='investment'?[op.data.accountId]:['transaction','recurring'].includes(op.kind)?[op.data.accountId,op.data.toAccountId].filter(Boolean):[];
 for(const id of refs){const a=await db.prepare("SELECT * FROM records WHERE id=? AND kind='account' AND deleted=0").bind(id).first();if(!a)throw Error('关联账户不存在');if(op.kind==='investment'&&JSON.parse(a.data).type!=='investment')throw Error('投资必须关联投资账户');}
 if(op.kind==='account'){
 const current=await db.prepare('SELECT * FROM records WHERE id=?').bind(op.id).first();
 if(op.deleted||(current&&JSON.parse(current.data).type==='investment'&&op.data.type!=='investment')){
 const refs=await db.prepare("SELECT id FROM records WHERE deleted=0 AND ((kind='investment' AND json_extract(data,'$.accountId')=?) OR (kind IN ('transaction','recurring') AND (json_extract(data,'$.accountId')=? OR json_extract(data,'$.toAccountId')=?))) LIMIT 1").bind(op.id,op.id,op.id).first();if(refs)throw Error('账户仍有关联流水或持仓，请先处理关联记录');
 }}
 const date=new Date().toISOString(),data=JSON.stringify(op.data);
 // The same guards are evaluated by SQLite inside the atomic write, closing the
 // gap between a reference check and a simultaneous account deletion.
 const guards=['NOT EXISTS (SELECT 1 FROM history WHERE op_id=?)'],args=[op.opId];
 for(const id of refs){guards.push("EXISTS (SELECT 1 FROM records WHERE id=? AND kind='account' AND deleted=0"+(op.kind==='investment'?" AND json_extract(data,'$.type')='investment'":"")+")");args.push(id);}
 if(op.kind==='account'&&(op.deleted||op.data.type!=='investment')){
  const scope=op.deleted?"(kind IN ('investment','transaction','recurring') AND (json_extract(data,'$.accountId')=? OR json_extract(data,'$.toAccountId')=?))":"(kind='investment' AND (json_extract(data,'$.accountId')=? OR json_extract(data,'$.toAccountId')=?))";
  guards.push('NOT EXISTS (SELECT 1 FROM records WHERE deleted=0 AND '+scope+')');args.push(op.id,op.id);
 }
 if(op.kind==='budget'&&!op.deleted){guards.push("NOT EXISTS (SELECT 1 FROM records WHERE kind='budget' AND deleted=0 AND id<>? AND COALESCE(json_extract(data,'$.period'),'month')=? AND CASE WHEN COALESCE(json_extract(data,'$.period'),'month')='year' THEN json_extract(data,'$.year') ELSE json_extract(data,'$.month') END=? AND json_extract(data,'$.category')=? AND COALESCE(json_extract(data,'$.bookId'),'')=?)");args.push(op.id,op.data.period||'month',op.data.period==='year'?op.data.year:op.data.month,op.data.category,op.data.bookId||'');}
 if(fundingRevision!==null){guards.push('(SELECT COALESCE(MAX(seq),0) FROM history)=?');args.push(fundingRevision);}
 const guard=guards.join(' AND ');
 const sql=op.baseVersion===0?
 db.prepare('INSERT OR IGNORE INTO records(id,kind,data,version,deleted,op_id,updated_at) SELECT ?,?,?,1,?,?,? WHERE '+guard).bind(op.id,op.kind,data,op.deleted?1:0,op.opId,date,...args):
 db.prepare('UPDATE records SET data=?,version=version+1,deleted=?,op_id=?,updated_at=? WHERE id=? AND version=? AND kind=? AND '+guard).bind(data,op.deleted?1:0,op.opId,date,op.id,op.baseVersion,op.kind,...args);
 const result=await db.batch([sql,db.prepare('INSERT OR IGNORE INTO history(op_id,record_id,kind,data,version,deleted,updated_at) SELECT op_id,id,kind,data,version,deleted,updated_at FROM records WHERE id=? AND op_id=?').bind(op.id,op.opId)]);
 const record=unpack(await db.prepare('SELECT * FROM records WHERE id=?').bind(op.id).first());
 if(result[0].meta.changes)return {ok:true,record};
 const replay=await db.prepare('SELECT * FROM history WHERE op_id=?').bind(op.opId).first();
 if(replay){if(replay.record_id!==op.id||replay.kind!==op.kind||canonical(JSON.parse(replay.data))!==canonical(op.data)||!!replay.deleted!==!!op.deleted)throw Error('操作编号已被不同内容使用');return {ok:true,replayed:true,record};}
 if(fundingRevision!==null)return {ok:false,conflict:true,record};
 if((!record&&op.baseVersion===0)||(record?.version===op.baseVersion&&record.kind===op.kind))throw Error('关联记录已改变，或该分类预算已存在，请刷新后检查');
 return {ok:false,conflict:true,record};
}
export async function snapshot(db){
 for(let attempt=0;attempt<3;attempt++){
  const before=await db.prepare('SELECT COALESCE(MAX(seq),0) AS revision FROM history').first();
  const tables={};for(const name of ['records','history','runtime'])tables[name]=await readRows(db,name);
  const after=await db.prepare('SELECT COALESCE(MAX(seq),0) AS revision FROM history').first();
  if(before.revision===after.revision)return {schema:1,application:'personal-finance',generatedAt:new Date().toISOString(),tables};
 }
 throw Error('记录正在更新，请稍后重试备份');
}

export async function contextRows(db,after){
 const {revision}=await db.prepare('SELECT COALESCE(MAX(seq),0) AS revision FROM history').first();
 const delta=Number.isSafeInteger(after)&&after>=0&&after<=revision;
 const rows=delta?(await db.prepare('SELECT * FROM records WHERE id IN (SELECT record_id FROM history WHERE seq>? AND seq<=?)').bind(after,revision).all()).results.map(unpack):await list(db);
 return {rows,cursor:revision,delta};
}
