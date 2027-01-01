// TinyASR v10, pinned upstream WASM; English pack and Silero VAD. No network requests for audio.
const ctx=self as unknown as {postMessage:(m:unknown)=>void;onmessage:((e:MessageEvent)=>void)|null}
const files={
 'tinyasr.wasm':'feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7',
 'english-part-0.bin':'681e3c94e13dadd6f52631e62d9b8a905e6ad84a5ad1c974092342f163e7ea68',
 'english-part-1.bin':'a48cfc34e8d20e790ff46054f3c4959bac13488eb3a5da8971c1d8753f92e09c',
 'silero-vad-gzip.bin':'4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13'
}
const CACHE='fieldvoice-model-v10-688bb321-split'
type Api={memory:WebAssembly.Memory;[k:string]:any}
let x:Api|null=null, model=0
async function asset(base:string,name:keyof typeof files) {
 const url=new URL(name,base).href
 const cache=await caches.open(CACHE)
 let res=await cache.match(url);let cached=!!res
 if(!res){res=await fetch(url);if(!res.ok)throw Error('Model download failed: '+res.status)}
 const b=await res.arrayBuffer();const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b))).map(v=>v.toString(16).padStart(2,'0')).join('')
 if(hash!==files[name]){if(cached)await cache.delete(url);throw Error('Model checksum did not match. Retry setup.')}
 if(!cached)await cache.put(url,new Response(b,{headers:{'Content-Type':'application/octet-stream'}}))
 ctx.postMessage({type:'progress',text:name.startsWith('english-part')?'English pack part verified':name==='tinyasr.wasm'?'Engine verified':'Voice activity model verified'})
 return b
}
async function unzip(buf:ArrayBuffer){return new Uint8Array(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())}
const mem=()=>new Uint8Array(x!.memory.buffer)
function str(p:number){if(!p)return '';let e=p;const m=mem();while(e<m.length&&m[e])e++;return new TextDecoder().decode(m.subarray(p,e))}
function put(b:Uint8Array){const p=x!.tinyasr_alloc(b.byteLength);if(!p)throw Error('Not enough memory for speech recognition.');mem().set(b,p);return p}
async function init(base:string){
 if(model&&x)return
 const wasm=await asset(base,'tinyasr.wasm'),vad=await unzip(await asset(base,'silero-vad-gzip.bin'))
 const p0=await asset(base,'english-part-0.bin'),p1=await asset(base,'english-part-1.bin');const combined=new Uint8Array(p0.byteLength+p1.byteLength);combined.set(new Uint8Array(p0));combined.set(new Uint8Array(p1),p0.byteLength);const speech=await unzip(combined.buffer)
 x=(await WebAssembly.instantiate(wasm,{env:{now:()=>performance.now()/1000}})).instance.exports as unknown as Api
 if(x.tinyasr_version()!==10)throw Error('Unexpected TinyASR engine version.')
 const a=put(speech),v=put(vad),err=x.tinyasr_alloc(512);mem()[err]=0
 try{model=x.tinyasr_load(a,speech.length,v,vad.length,err,512);if(!model)throw Error(str(err)||'Speech model failed to load.')}finally{x.tinyasr_dealloc(a,speech.length);x.tinyasr_dealloc(v,vad.length);x.tinyasr_dealloc(err,512)}
}
function recognize(pcm:Float32Array){
 if(!x||!model)throw Error('Set up English dictation first.')
 if(pcm.length>16000*90)throw Error('Recordings are limited to 90 seconds.')
 const l=new TextEncoder().encode('en\0'),lp=put(l),err=x.tinyasr_alloc(512);mem()[err]=0
 let f=0;try{f=x.tinyasr_file_new(model,lp,1,err,512);if(!f)throw Error(str(err)||'Could not start recognition.')}finally{x.tinyasr_dealloc(lp,l.length);x.tinyasr_dealloc(err,512)}
 const words:{text:string;join?:boolean}[]=[]
 function drain(){let p:number;while((p=x!.tinyasr_file_next(f))){const w=JSON.parse(str(p));if(!Array.isArray(w))throw Error('Invalid recognition result');words.push(...w)}}
 try{for(let i=0;i<pcm.length;i+=80000){const a=pcm.subarray(i,i+80000),p=x.tinyasr_alloc(a.byteLength);if(!p)throw Error('Insufficient speech memory');try{new Float32Array(x.memory.buffer,p,a.length).set(a);x.tinyasr_file_push(f,p,a.length);drain()}finally{x.tinyasr_dealloc(p,a.byteLength)}ctx.postMessage({type:'progress',text:'Recognizing locally… '+Math.round(Math.min(1,(i+a.length)/pcm.length)*100)+'%'})}x.tinyasr_file_finish(f);drain();return words.map((w,i)=>(i&&!w.join?' ':'')+w.text).join('').trim()}finally{x.tinyasr_file_free(f)}
}
ctx.onmessage=async e=>{try{if(e.data.type==='init'){await init(e.data.base);ctx.postMessage({type:'ready'})}else if(e.data.type==='transcribe'){ctx.postMessage({type:'result',text:recognize(new Float32Array(e.data.pcm))})}}catch(err){ctx.postMessage({type:'error',text:err instanceof Error?err.message:String(err)})}}
