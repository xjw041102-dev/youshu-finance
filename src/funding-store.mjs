import {validateFundingGraph} from '../public/funding.js';
const fundingKinds=['budget','goal','goalFunding','fundingPlan','allocationPlan'];
export async function fundingGuard(db,operations){
 if(!operations.some(o=>[...fundingKinds,'account','investment','transaction'].includes(o.kind)))return null;
 const exists=await db.prepare("SELECT id FROM records WHERE kind IN ('goalFunding','fundingPlan','allocationPlan') AND deleted=0 LIMIT 1").first();
 if(!exists&&!operations.some(o=>fundingKinds.includes(o.kind)))return null;
 const {revision}=await db.prepare('SELECT COALESCE(MAX(seq),0) revision FROM history').first();
 const raw=(await db.prepare(`SELECT * FROM records WHERE deleted=0 AND (kind IN ('budget','goal','goalFunding','fundingPlan','allocationPlan','account','investment') OR id IN (SELECT json_extract(data,'$.transactionId') FROM records WHERE kind='goalFunding' AND deleted=0) OR id IN (SELECT value FROM json_each(?)))`).bind(JSON.stringify(operations.flatMap(o=>[o.id,o.data?.transactionId].filter(Boolean)))).all()).results;
 const before=raw.map(r=>({id:r.id,kind:r.kind,data:JSON.parse(r.data),deleted:!!r.deleted})),map=new Map(before.map(r=>[r.id,r]));
 const done=new Set((await db.prepare('SELECT op_id FROM history WHERE op_id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(operations.map(o=>o.opId))).all()).results.map(r=>r.op_id));
 for(const op of operations)if(!done.has(op.opId))map.set(op.id,{...op});
 validateFundingGraph([...map.values()],before);
 return revision;
}
export function revisionCheck(db,revision){return db.prepare("SELECT CASE WHEN (SELECT COALESCE(MAX(seq),0) FROM history)<>? THEN json('batch conflict') ELSE 1 END valid").bind(revision);}
