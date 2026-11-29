const referenceSeries={};
import {historyResponse} from './mirror-history.mjs';
import {savePriceSnapshot,applyPriceSnapshot} from './price-snapshot.mjs';
import {cloudInvestmentMarket} from './investment-market.mjs';
import {commitBatch} from './batch.mjs';
import {auth,startPair,COOKIE} from './auth.mjs';
import {list,commit,snapshot,contextRows} from './store.mjs';
import {analysis,month,books} from '../public/domain.js';
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const json=(v,status=200,extra={})=>Response.json(v,{status,headers:{...headers,...extra}});
const same=req=>req.headers.get('origin')===new URL(req.url).origin;
async function body(req,max=100000){const text=await req.text();if(text.length>max)throw Error('内容过长');return JSON.parse(text);}
export default {async fetch(req,env){const url=new URL(req.url),path=url.pathname;
 try{
  if(path==='/health')return json({ok:true,app:'personal-finance',version:'1.0.0'});
  if(!path.startsWith('/api/')){
   if(!['GET','HEAD'].includes(req.method))return json({error:'Method not allowed'},405);
   const res=await env.ASSETS.fetch(req),h=new Headers(res.headers);h.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; media-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");for(const [k,v]of Object.entries(headers))h.set(k,v);return new Response(res.body,{status:res.status,headers:h});
  }
  if(req.headers.has('origin')&&!same(req))return json({error:'来源不符'},403);
  if(!['GET','HEAD'].includes(req.method)&&!req.headers.has('authorization')&&!same(req))return json({error:'来源不符'},403);
  const who=await auth(req,env);
  if(path==='/api/device/start'&&req.method==='POST'){if(!same(req))return json({error:'来源不符'},403);const p=await startPair(req,env);return json({code:p.code,id:p.id},200,{'Set-Cookie':p.cookie});}
  if(path==='/api/device/status')return json({status:who?.role||'unpaired',local:false});
  if(!who||who.role==='pending')return json({error:'请先连接这台设备'},401);
  if(path==='/api/market-reference'&&req.method==='GET')return json(referenceSeries);
  if(path==='/api/market-series'&&req.method==='GET')return historyResponse(url);
  if(path==='/api/local/investment-market'&&req.method==='GET'){
   try{
    const market=await cloudInvestmentMarket(url,env);
    try{return json(await applyPriceSnapshot(env.DB,market));}catch{return json(market);}
   }
   catch(e){return json({error:e instanceof RangeError?'请检查证券代码或证券数量':'行情暂时不可用'},e instanceof RangeError?400:503);}
  }
  if(path==='/api/investment-mirror'&&req.method==='POST'){
   if(who.role!=='owner')return json({error:'仅限已授权的本机同步行情'},403);
   try{return json(await savePriceSnapshot(env.DB,await body(req,55000)));}
   catch(e){if(e instanceof RangeError||e instanceof TypeError||e instanceof SyntaxError)return json({error:'行情字段无效'},400);throw e;}
  }
  if(path==='/api/revision'&&req.method==='GET')return json(await env.DB.prepare('SELECT COALESCE(MAX(seq),0) AS revision FROM history').first());
  if(path==='/api/context'&&req.method==='GET'){const rt=(await env.DB.prepare("SELECT * FROM runtime WHERE id NOT GLOB 'investment_quote:*'").all()).results;return json({...await contextRows(env.DB,url.searchParams.has('after')?Number(url.searchParams.get('after')):undefined),runtime:Object.fromEntries(rt.map(r=>[r.id,JSON.parse(r.value)])),serverTime:new Date().toISOString()});}
  if(path==='/api/commit-batch'&&req.method==='POST'){const b=await body(req,12000000);const r=await commitBatch(env.DB,b.operations);return json(r,r.conflict?409:200);}
  if(path==='/api/commit'&&req.method==='POST'){const r=await commit(env.DB,await body(req));return json(r,r.conflict?409:200);}
  if(path==='/api/export'&&req.method==='GET')return json(await snapshot(env.DB));
  if(path==='/api/analysis'&&req.method==='GET')return json(analysis(await list(env.DB),/^\d{4}-\d{2}$/.test(url.searchParams.get('month')||'')?url.searchParams.get('month'):month(),books.some(b=>b[0]===url.searchParams.get('book'))?url.searchParams.get('book'):''));
  if(path==='/api/backup-status'&&req.method==='POST'&&who.role==='owner'){const b=await body(req);await env.DB.prepare("INSERT INTO runtime(id,value) VALUES('backup',?) ON CONFLICT(id) DO UPDATE SET value=excluded.value").bind(JSON.stringify(b)).run();return json({ok:true});}
  if(path==='/api/devices'&&req.method==='GET')return json({devices:(await env.DB.prepare('SELECT id,name,status,pair_code,expires_at FROM devices WHERE expires_at>? AND status IN (\'pending\',\'active\')').bind(Date.now()).all()).results,current:who.id});
  if(path==='/api/device/approve'&&req.method==='POST'){const b=await body(req);if(!/^[A-F0-9]{10}$/.test(b.code||''))throw Error('配对码不正确');const r=await env.DB.prepare("UPDATE devices SET status='active',pair_code=NULL,expires_at=? WHERE id=? AND pair_code=? AND status='pending' AND expires_at>?").bind(Date.now()+90*86400000,b.id,b.code,Date.now()).run();return json({approved:r.meta.changes===1});}
  if(path==='/api/device/revoke'&&req.method==='POST'){const b=await body(req);await env.DB.prepare("UPDATE devices SET status='revoked',pair_code=NULL WHERE id=?").bind(b.id).run();return json({ok:true});}
  if(path==='/api/logout'&&req.method==='POST')return json({ok:true},200,{'Set-Cookie':`${COOKIE}=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0`});
  return json({error:'功能不存在'},404);
 }catch(e){if(e instanceof SyntaxError)return json({error:'数据格式不正确'},400);const allowed=/^(记录|操作|金额|文字|币种|汇率|人民币|请|转出|投资|账户|关联|内容|配对|目标|资金|流水|取用|该|每月|暂停|资产|批次|已有)/.test(e.message);return json({error:allowed?e.message:'暂时无法连接，待同步修改保留在本机'},allowed?400:503);}
}};
