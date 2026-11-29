import {DatabaseSync} from 'node:sqlite';
import {readFileSync,mkdirSync,chmodSync} from 'node:fs';
import {dirname} from 'node:path';
export function openLedger(file){
 mkdirSync(dirname(file),{recursive:true,mode:0o700});
 const raw=new DatabaseSync(file);chmodSync(file,0o600);
 raw.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
 raw.exec(readFileSync(new URL('../migrations/0001.sql',import.meta.url),'utf8'));
 const make=(sql,args=[])=>({bind(...values){return make(sql,values);},first(){return raw.prepare(sql).get(...args)??null;},all(){return {results:raw.prepare(sql).all(...args)};},run(){const r=raw.prepare(sql).run(...args);return {meta:{changes:Number(r.changes)}};},execute(){const s=raw.prepare(sql);if(s.columns().length)return {results:s.all(...args),meta:{changes:0}};const r=s.run(...args);return {results:[],meta:{changes:Number(r.changes)}};}});
 return {raw,prepare:sql=>make(sql),async batch(items){raw.exec('BEGIN IMMEDIATE');try{const r=items.map(i=>i.execute());raw.exec('COMMIT');return r;}catch(e){raw.exec('ROLLBACK');throw e;}},close(){raw.close();}};
}
