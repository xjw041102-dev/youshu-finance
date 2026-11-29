import http from 'node:http';
import {readFile,mkdir,writeFile,stat,realpath} from 'node:fs/promises';
import {resolve,join,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {homedir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {openLedger} from './sqlite.mjs';
import {contextRows,commit,snapshot} from '../src/store.mjs';
import {commitBatch} from '../src/batch.mjs';
import {historyResponse} from '../src/mirror-history.mjs';
import {validate} from '../public/domain.js';
import {validateFundingGraph} from '../public/funding.js';
const root=fileURLToPath(new URL('../public/',import.meta.url));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2'};
const security={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; media-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"};
export async function startServer({port=Number(process.env.PORT||8840),dataDir=process.env.YOUSHU_DATA_DIR||join(homedir(),'.youshu-finance')}={}){
 await mkdir(dataDir,{recursive:true,mode:0o700});
 const db=openLedger(join(dataDir,'ledger.sqlite')),session=randomBytes(32).toString('hex');
 let chain=Promise.resolve(),actualPort;
 const json=(res,value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8',...security});res.end(JSON.stringify(value));};
 async function body(req){let text='';for await(const chunk of req){text+=chunk;if(Buffer.byteLength(text)>12_000_000)throw Error('内容过长');}return JSON.parse(text);}
 async function handle(req,res){
  const origin='http://127.0.0.1:'+actualPort;
  if(!['127.0.0.1:'+actualPort,'localhost:'+actualPort].includes(req.headers.host))return json(res,{error:'Host 不符'},403);
  const self='http://'+req.headers.host,url=new URL(req.url,self);
  if(req.headers.origin&&req.headers.origin!==self)return json(res,{error:'来源不符'},403);
  if(req.headers['sec-fetch-site']==='cross-site')return json(res,{error:'来源不符'},403);
  if(url.pathname==='/health')return json(res,{ok:true,app:'youshu-finance',version:'0.1.0'});
  if(url.pathname.startsWith('/api/')){
   if(!req.headers.cookie?.split(';').some(x=>x.trim()==='youshu_local='+session))return json(res,{error:'请重新打开本机页面'},401);
   if(req.method!=='GET'&&req.headers.origin!==self)return json(res,{error:'来源不符'},403);
   const path=url.pathname;
   if(path==='/api/device/status'&&req.method==='GET')return json(res,{status:'owner',local:true,standalone:true});
   if(path==='/api/context'&&req.method==='GET')return json(res,{...await contextRows(db,url.searchParams.has('after')?Number(url.searchParams.get('after')):undefined),runtime:{standalone:true},serverTime:new Date().toISOString()});
   if(path==='/api/commit-batch'&&req.method==='POST'){const r=await commitBatch(db,(await body(req)).operations);return json(res,r,r.conflict?409:200);}
   if(path==='/api/commit'&&req.method==='POST'){const r=await commit(db,await body(req));return json(res,r,r.conflict?409:200);}
   if(path==='/api/export'&&req.method==='GET')return json(res,await snapshot(db));
   if(path==='/api/local/backup'&&req.method==='POST'){
    const snap=await snapshot(db);const dir=join(dataDir,'backups');await mkdir(dir,{recursive:true,mode:0o700});
    await writeFile(join(dir,new Date().toISOString().replace(/[:.]/g,'-')+'.json'),JSON.stringify(snap),{mode:0o600,flag:'wx'});
    return json(res,{ok:true,localVerified:true});
   }
   if(path==='/api/restore'&&req.method==='POST'){
    const input=await body(req);
    if(input.schema!==1||input.application!=='personal-finance'||!Array.isArray(input.tables?.records)||input.localPendingOperations?.length)throw Error('请使用已完成保存的完整账本备份');
    if(db.prepare('SELECT COUNT(*) n FROM records').first().n)throw Error('恢复仅允许写入空账本，请使用新的数据目录');
    if(!input.tables.records.length||input.tables.records.length>10000)throw Error('备份记录数量须为1到10000条');
    const records=input.tables.records.map(r=>({...r,data:typeof r.data==='string'?JSON.parse(r.data):r.data}));
    for(const r of records)validate(r.kind,r.data);
    validateFundingGraph(records,[]);
    // Restore current state atomically. Original history remains in the backup file.
    const ops=records.filter(r=>!r.deleted).map(r=>({id:r.id,kind:r.kind,data:r.data,baseVersion:0,opId:randomBytes(16).toString('hex')}));
    const r=await commitBatch(db,ops);return json(res,r,r.conflict?409:200);
   }
   if(path==='/api/market-reference'&&req.method==='GET')return json(res,{});
   if(path==='/api/market-series'&&req.method==='GET'){
    const response=await historyResponse(url);res.writeHead(response.status,{'Content-Type':'application/json',...security});return res.end(await response.text());
   }
   return json(res,{error:'此发行版未启用该服务'},404);
  }
  if(!['GET','HEAD'].includes(req.method))return json(res,{error:'方法不支持'},405);
  const rel=decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname);
  const file=resolve(root,'.'+rel);if(!file.startsWith(resolve(root)+sep))return json(res,{error:'路径无效'},403);
  try{
   const real=await realpath(file);if(!real.startsWith(resolve(root)+sep))return json(res,{error:'路径无效'},403);
   const bytes=await readFile(real);res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream',...security,...(file.endsWith('index.html')?{'Set-Cookie':`youshu_local=${session}; HttpOnly; SameSite=Strict; Path=/`}:{})});res.end(req.method==='HEAD'?undefined:bytes);
  }catch{return json(res,{error:'文件不存在；请先运行 npm run build'},404);}
 }
 const server=http.createServer((req,res)=>{
  // Serialize ledger operations, including reads, across SQLite transaction boundaries.
  chain=chain.then(()=>handle(req,res)).catch(e=>{if(!res.headersSent)json(res,{error:/^(请|记录|操作|金额|文字|币种|汇率|人民币|转出|投资|账户|关联|内容|目标|资金|流水|取用|该|每月|暂停|资产|批次|已有|恢复|备份)/.test(e.message)?e.message:'请求未完成'},400);else res.end();});
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});actualPort=server.address().port;
 return {url:'http://127.0.0.1:'+actualPort,close:()=>new Promise(resolve=>server.close(()=>{db.close();resolve();}))};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const app=await startServer();console.log('有数已启动：'+app.url+'\n按 Ctrl+C 停止。数据保存在独立的有数数据目录。');
 for(const s of ['SIGINT','SIGTERM'])process.once(s,async()=>{await app.close();process.exit(0);});
}
