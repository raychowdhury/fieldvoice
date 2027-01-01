import {readdir,readFile,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import path from 'node:path'
const root='dist'
async function walk(dir){const entries=await readdir(dir,{withFileTypes:true});let out=[];for(const e of entries){const p=path.join(dir,e.name);if(e.isDirectory()&&e.name!=='asr')out.push(...await walk(p));else if(e.isFile()&&e.name!=='sw.js')out.push(p.replace(/^dist\//,''))}return out}
const files=(await walk(root)).sort()
const hash=createHash('sha256');for(const file of files)hash.update(await readFile(path.join(root,file)));const version='fieldvoice-shell-'+hash.digest('hex').slice(0,12)
// No skipWaiting: an open page still needs its own version's hashed files (e.g. the speech worker), so an update activates once old pages close.
const code=`const CACHE=${JSON.stringify(version)};
const FILES=${JSON.stringify(['./',...files.map(f=>'./'+f)])};
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES))));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('fieldvoice-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin||u.pathname.includes('/asr/'))return;
 if(e.request.mode==='navigate'){e.respondWith(caches.open(CACHE).then(c=>c.match('./index.html').then(r=>r||fetch(e.request))));return;}
 e.respondWith(caches.open(CACHE).then(c=>c.match(e.request.url,{ignoreVary:true}).then(r=>r||fetch(e.request))));
});`
await writeFile(path.join(root,'sw.js'),code)
