import {randomBytes,timingSafeEqual} from 'node:crypto';
import {hash} from './store.mjs';
export const COOKIE='__Host-finance_device';
export function equal(a,b){return typeof a==='string'&&typeof b==='string'&&a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));}
export async function auth(req,env){
 const raw=req.headers.get('authorization')||'';
 if(raw.startsWith('Bearer ')){const h=hash(raw.slice(7));if(env.OWNER_HASH&&equal(h,env.OWNER_HASH))return {role:'owner',id:'owner'};return null;}
 const t=(req.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);if(!t||!/^[a-f0-9]{64}$/.test(t))return null;
 const d=await env.DB.prepare("SELECT id,status,expires_at FROM devices WHERE token_hash=? AND expires_at>?").bind(hash(t),Date.now()).first();return d&&['active','pending'].includes(d.status)?{role:d.status==='active'?'device':'pending',id:d.id}:null;
}
export async function startPair(req,env){
 const now=Date.now(),ip=hash(req.headers.get('cf-connecting-ip')||'local');
 const recent=await env.DB.prepare('SELECT COUNT(*) n FROM devices WHERE ip_hash=? AND created_at>?').bind(ip,now-600000).first();if(recent.n>=5)throw Error('请十分钟后再试');
 const t=randomBytes(32).toString('hex'),code=randomBytes(5).toString('hex').toUpperCase(),id=crypto.randomUUID();
 await env.DB.prepare('INSERT INTO devices(id,token_hash,pair_code,name,status,created_at,expires_at,ip_hash) VALUES(?,?,?,?,?,?,?,?)').bind(id,hash(t),code,(req.headers.get('user-agent')||'设备').slice(0,150),'pending',now,now+600000,ip).run();
 return {id,code,cookie:`${COOKIE}=${t}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=7776000`};
}
