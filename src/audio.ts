export async function decodeAudio(blob:Blob){
 if(blob.size>30*1024*1024)throw Error('Voice note must be smaller than 30 MB.')
 const ctx=new AudioContext()
 try{const decoded=await ctx.decodeAudioData(await blob.arrayBuffer());if(decoded.duration>90)throw Error('Voice notes are limited to 90 seconds.');if(decoded.duration<.35)throw Error('Record a little longer.');const length=Math.max(1,Math.round(decoded.duration*16000));const offline=new OfflineAudioContext(1,length,16000);const source=offline.createBufferSource();source.buffer=decoded;source.connect(offline.destination);source.start();const rendered=await offline.startRendering();return rendered.getChannelData(0).slice()}finally{await ctx.close().catch(()=>{})}
}
