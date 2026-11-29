import {readdir,readFile} from 'node:fs/promises';
import {join,extname} from 'node:path';
const skip=new Set(['.git','node_modules','.wrangler','data','backups']);
const bad=[];let count=0;
async function scan(dir){for(const item of await readdir(dir,{withFileTypes:true})){if(skip.has(item.name))continue;const file=join(dir,item.name);if(item.isDirectory()){await scan(file);continue;}count++;
 if(/\.(sqlite|db|mp4|mov|xlsx|csv)(?:-|$)/i.test(item.name)||/^\.env(?:\.|$)/.test(item.name)&&item.name!=='.env.example')bad.push(file+': private data or configuration file');
 if(!['.js','.mjs','.json','.jsonc','.html','.md','.css','.sql','.yml','.example',''].includes(extname(file)))continue;
 const s=await readFile(file,'utf8');
 if(/(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|sk-[A-Za-z0-9]{24,}|-----BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY-----)/.test(s))bad.push(file+': credential pattern');
 if(/\/(?:Users|home)\/[A-Za-z][^\s"'<>]+/.test(s))bad.push(file+': machine-specific home path');
 if(/"(?:ownerKey|apiKey|password)"\s*:\s*"[^"\s]{12,}"/.test(s))bad.push(file+': embedded credential');
}}
await scan('.');if(bad.length){console.error(bad.join('\n'));process.exitCode=1;}else console.log(`Release scan passed: ${count} files; no matched private file or credential patterns. Manual review is still required.`);
