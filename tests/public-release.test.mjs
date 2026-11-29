import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startServer} from '../server/index.mjs';
import {monthlyIncomePlan,monthlyExpensePlan,incomeMonth} from '../public/ledger-model.js';
import {configureTargets,targets,quoteSymbol} from '../public/investment-rules.js';
import {validate,active} from '../public/domain.js';
const row=(kind,id,data)=>({kind,id,data,version:1,deleted:false});
const account={name:'测试现金',type:'cash',bookId:'unassigned',balanceCents:98000,currency:'CNY',fx:1,asOf:'2024-02-01'};
const tx={type:'expense',category:'餐饮',date:'2024-02-02',amountCents:2300,merchant:'测试午餐',currency:'CNY',fx:1,accountId:'a',bookId:'unassigned'};
const op=(kind,id,data,baseVersion=0)=>({kind,id,data,baseVersion,opId:crypto.randomUUID()});
async function client(app){const r=await fetch(app.url);assert.equal(r.status,200);const cookie=r.headers.get('set-cookie').split(';')[0];return async(path,body,extra={})=>{const r=await fetch(app.url+path,{method:body===undefined?'GET':'POST',headers:{cookie,Origin:app.url,...(body===undefined?{}:{'Content-Type':'application/json'}),...extra},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json()};};}
test('empty defaults, flexible dates and editable budgets',()=>{
 assert.equal(monthlyIncomePlan([],'2024-01'),0);assert.equal(monthlyExpensePlan([],'2024-01'),0);
 assert.equal(incomeMonth({...tx,type:'income',date:'2024-02-29',category:'生活费'}),'2024-02');
 const rows=[row('fundingPlan','p',{period:'month',key:'2024-02',incomeCents:710000,expenseCents:360000,carryIncome:true,goalAmounts:{}})];
 assert.equal(monthlyIncomePlan(rows,'2024-03'),710000);assert.equal(monthlyExpensePlan(rows,'2024-03'),360000);assert.equal(monthlyExpensePlan(rows,'2024-01'),0);
 assert.equal(active([row('transaction','old',{...tx,date:'2020-05-03'})],'transaction').length,1);
});
test('investment targets have no personal default; validation and fund symbols',()=>{
 configureTargets([]);assert.equal(targets.length,0);assert.equal(quoteSymbol({symbol:'F000001'}),'F000001');
 const data={targets:[{symbol:'TEST',name:'测试目标',weight:100,tag:'其他'}]};validate('preferences',data);
 configureTargets([row('preferences','public_preferences',data)]);assert.equal(targets[0].weight,100);configureTargets([]);
 assert.throws(()=>validate('preferences',{targets:[{...data.targets[0],weight:75}]}));
});
test('local ledger: empty, origin protection, commits, conflicts, backup, restore and restart',async()=>{
 const dataDir=await mkdtemp(join(tmpdir(),'youshu-test-'));let app=await startServer({port:0,dataDir});
 let snapshot;
 try{
  const unauth=await fetch(app.url+'/api/context');assert.equal(unauth.status,401);
  const req=await client(app);assert.equal((await req('/api/context')).data.rows.length,0);
  assert.equal((await req('/api/context',undefined,{Origin:'https://untrusted.invalid'})).status,403);
  const batch=[op('account','a',account),op('transaction','t',tx)];
  assert.equal((await req('/api/commit-batch',{operations:batch})).data.ok,true);
  assert.equal((await req('/api/commit-batch',{operations:batch})).data.ok,true);
  assert.equal((await req('/api/context')).data.rows.length,2);
  assert.equal((await req('/api/commit-batch',{operations:[op('transaction','t',{...tx,amountCents:4400},0)]})).status,409);
  assert.equal((await req('/api/commit-batch',{operations:[op('transaction','t',{...tx,amountCents:4400},1)]})).data.ok,true);
  assert.equal((await req('/api/commit',{...op('account','a',account,1),deleted:true})).status,400);
  assert.equal((await req('/api/local/backup',{})).data.localVerified,true);
  snapshot=(await req('/api/export')).data;assert.equal(snapshot.tables.records.length,2);
  assert.equal((await req('/api/restore',snapshot)).status,400);
 }finally{await app.close();}
 app=await startServer({port:0,dataDir});try{const req=await client(app);const rows=(await req('/api/context')).data.rows;assert.equal(rows.length,2);assert.equal(rows.find(x=>x.id==='t').data.amountCents,4400);}finally{await app.close();}
 const restored=await startServer({port:0,dataDir:await mkdtemp(join(tmpdir(),'youshu-restore-'))});try{const req=await client(restored);assert.equal((await req('/api/restore',snapshot)).data.ok,true);assert.equal((await req('/api/context')).data.rows.length,2);}finally{await restored.close();}
});
