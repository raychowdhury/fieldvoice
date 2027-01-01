import React,{useEffect,useRef,useState} from 'react'
import{createRoot}from'react-dom/client'
import{FIELDS,blank,localDate,errors,appendText,parseBackup,MAX_BACKUP_BYTES,type Field,type Report}from './report'
import * as storage from './storage'
import{decodeAudio}from './audio'
import{makePdf,filename}from './pdf'
import './style.css'
function Icon({name,size=20}:{name:string;size?:number}){const paths:Record<string,React.ReactNode>={settings:<><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/><circle cx="12" cy="12" r="8"/></>,back:<path d="m14 6-6 6 6 6"/>,mic:<><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8"/></>,plus:<path d="M12 5v14M5 12h14"/>,camera:<><path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="4"/></>,download:<path d="M12 3v12m-5-5 5 5 5-5M5 17v4h14v-4"/>,upload:<path d="M12 16V4m-5 5 5-5 5 5M5 17v4h14v-4"/>,close:<path d="m6 6 12 12M18 6 6 18"/>,stop:<rect x="6" y="6" width="12" height="12" rx="2"/>,search:<><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></>};return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>}
type Phase='idle'|'starting'|'recording'|'processing'
function App(){
 const [screen,setScreen]=useState<'reports'|'editor'|'settings'>('reports');const [step,setStep]=useState(0);
 const [report,setReport]=useState<Report>(()=>blank());const ref=useRef(report)
 const [history,setHistory]=useState<Report[]>([]),[loaded,setLoaded]=useState(false),[saveStatus,setSaveStatus]=useState('Loading local drafts…'),[notice,setNotice]=useState(''),[search,setSearch]=useState(''),[online,setOnline]=useState(navigator.onLine),[offlineShell,setOfflineShell]=useState(false)
 const [model,setModel]=useState<'idle'|'loading'|'ready'|'error'>('idle'),[cached,setCached]=useState(false),[modelDetail,setModelDetail]=useState('English voice recognition runs locally after setup.')
 const worker=useRef<Worker|null>(null),pending=useRef<{resolve:(value:string)=>void;reject:(e:Error)=>void}|null>(null)
 const [phase,setPhase]=useState<Phase>('idle'),[active,setActive]=useState<Field|null>(null),[seconds,setSeconds]=useState(0),[progress,setProgress]=useState('')
 const recorder=useRef<MediaRecorder|null>(null),stream=useRef<MediaStream|null>(null),timer=useRef<number|undefined>(undefined),timeout=useRef<number|undefined>(undefined),cancelFlag=useRef(false),busy=useRef(false),operation=useRef(0)
 const [review,setReview]=useState<Report|null>(null),[confirmed,setConfirmed]=useState(false),[showErrors,setShowErrors]=useState(false)
 const [photoBusy,setPhotoBusy]=useState(false);const queue=useRef<Promise<unknown>>(Promise.resolve());const version=useRef(0);const unsaved=useRef(new Set<string>())
 // One tab edits a report at a time. Web Locks are released by the browser if a tab closes or crashes.
 const locks=useRef(new Map<string,()=>void>()),editing=useRef<string|null>(null),opening=useRef(false)
 const fieldRef=useRef<Field>('completed'),voiceInput=useRef<HTMLInputElement>(null)
 useEffect(()=>{storage.list().then(records=>{setHistory(records);if(records[0]){ref.current=records[0];setReport(records[0])}setSaveStatus(records[0]?'Saved on this device':'No changes yet')}).catch(e=>{setNotice('Local storage unavailable: '+e.message+'. Export a backup before leaving.');setSaveStatus('Local storage unavailable')}).finally(()=>setLoaded(true))
  const net=()=>setOnline(navigator.onLine);window.addEventListener('online',net);window.addEventListener('offline',net)
  if('serviceWorker'in navigator){navigator.serviceWorker.ready.then(()=>setOfflineShell(true)).catch(()=>{});navigator.serviceWorker.addEventListener('controllerchange',()=>setOfflineShell(true))}
  if('caches'in window)caches.open('fieldvoice-model-v10-688bb321-split').then(async c=>{const b=new URL('asr/',document.baseURI);setCached((await Promise.all(['tinyasr.wasm','english-part-0.bin','english-part-1.bin','silero-vad-gzip.bin'].map(f=>c.match(new URL(f,b).href)))).every(Boolean))}).catch(()=>{})
  return()=>{window.removeEventListener('online',net);window.removeEventListener('offline',net);stream.current?.getTracks().forEach(t=>t.stop());worker.current?.terminate();clearInterval(timer.current);clearTimeout(timeout.current)}
 },[])
 useEffect(()=>{if(screen!=='editor'&&!opening.current)editing.current=null;void releaseLocks();if(screen==='editor')return;const sync=()=>{if(!document.hidden)void refresh().catch(()=>{})};sync();window.addEventListener('focus',sync);document.addEventListener('visibilitychange',sync);return()=>{window.removeEventListener('focus',sync);document.removeEventListener('visibilitychange',sync)}},[screen,report.id])
 function claim(id:string){return new Promise<boolean>(resolve=>{if(locks.current.has(id)||!navigator.locks){resolve(true);return}navigator.locks.request('fieldvoice-report-'+id,{ifAvailable:true},lock=>{if(!lock){resolve(false);return}return new Promise<void>(release=>{locks.current.set(id,release);resolve(true)})}).catch(()=>resolve(true))})}
 // Keep the lock while a report has changes that only exist in this tab.
 async function releaseLocks(){await queue.current.catch(()=>{});for(const [id,release] of locks.current)if(id!==editing.current&&!unsaved.current.has(id)){locks.current.delete(id);release()}}
 async function refresh(){await queue.current.catch(()=>{});const stored=await storage.list();setHistory(h=>[...h.filter(x=>unsaved.current.has(x.id)),...stored.filter(x=>!unsaved.current.has(x.id))].sort((a,b)=>b.updated.localeCompare(a.updated)))}
 function persist(next:Report){ref.current=next;setReport(next);setHistory(old=>[next,...old.filter(x=>x.id!==next.id)].sort((a,b)=>b.updated.localeCompare(a.updated)));setSaveStatus('Saving…');const v=++version.current;const job=queue.current.catch(()=>{}).then(()=>storage.save(next));queue.current=job;job.then(()=>{unsaved.current.delete(next.id);if(v===version.current)setSaveStatus('Saved on this device')}).catch(e=>{unsaved.current.add(next.id);if(v===version.current)setSaveStatus('Save failed — export backup');setNotice('Could not save changes locally. Your current changes are still open. Export a JSON backup now. '+e.message)})}
 function change(p:Partial<Report>){const r={...ref.current,...p,updated:new Date().toISOString()};persist(r);const relevantErrors=errors(r);if(showErrors&&!(step===0?['site','author','date']:step===1?['completed']:Object.keys(relevantErrors)).some(k=>relevantErrors[k])){setShowErrors(false);setNotice(n=>n.startsWith('Complete the highlighted')?'':n)}}
 async function open(r:Report,isNew=false){if(busy.current||photoBusy||opening.current)return;opening.current=true;try{
  await queue.current.catch(()=>{});if(!await claim(r.id)){setNotice('This report is open in another tab. Close it there to edit it here.');window.scrollTo(0,0);return}
  if(!isNew&&!unsaved.current.has(r.id)){const latest=await storage.get(r.id).catch(()=>r);if(!latest){setNotice('This report was deleted in another tab.');void releaseLocks();await refresh().catch(()=>{});return}r=latest}
  editing.current=r.id;ref.current=r;setReport(r);setShowErrors(false);setReview(null);setNotice('');setSaveStatus(unsaved.current.has(r.id)?'Save failed — export backup':isNew?'No changes yet':'Saved on this device');setStep(0);setScreen('editor');window.scrollTo(0,0)}finally{opening.current=false}}
 function fresh(duplicate=false){void open(blank(duplicate?ref.current.site:'',duplicate?ref.current.author:''),true)}
 async function deleteReport(r:Report){if(!window.confirm('Delete this local report? This cannot be undone unless you have a backup.'))return;try{await queue.current.catch(()=>{});if(!await claim(r.id)){setNotice('This report is open in another tab. Close it there before deleting it.');return}await storage.remove(r.id);unsaved.current.delete(r.id);setHistory(h=>h.filter(x=>x.id!==r.id));if(ref.current.id===r.id){const next=blank();ref.current=next;setReport(next);setSaveStatus('No changes yet')}setScreen('reports');window.scrollTo(0,0);setNotice('Report deleted from this device.')}catch(e){setNotice('Could not delete report: '+String(e))}finally{void releaseLocks()}}
 function setup(){
  if(model==='loading'||busy.current)return
  if(!('Worker'in window)||!('caches'in window)||!('DecompressionStream'in window)||!crypto.subtle){setModel('error');setModelDetail('Local dictation is unsupported in this browser. Typing works; try an updated browser over HTTPS.');return}
  setModel('loading');setModelDetail('Preparing English voice pack (about 35 MB)…');worker.current?.terminate()
  const w=new Worker(new URL('./asr.worker.ts',import.meta.url),{type:'module'});worker.current=w
  w.onmessage=e=>{const m=e.data;if(m.type==='progress'){setModelDetail(m.text);setProgress(m.text)}else if(m.type==='ready'){setModel('ready');setCached(true);setModelDetail('English pack ready. Audio stays on this device.');setProgress('')}else if(m.type==='result'){pending.current?.resolve(m.text);pending.current=null;setModelDetail('English pack ready. Audio stays on this device.')}else if(m.type==='error'){if(pending.current){pending.current.reject(Error(m.text));pending.current=null;setModelDetail('English pack ready. Audio stays on this device.')}else{setModel('error');setModelDetail(m.text+' Typing remains available.')}}}
  w.onerror=()=>{pending.current?.reject(Error('Speech engine stopped.'));pending.current=null;setModel('error');setModelDetail('Speech engine stopped. Retry setup or type your report.')}
  w.postMessage({type:'init',base:new URL('asr/',document.baseURI).href})
 }
 useEffect(()=>{if(screen==='editor'&&loaded&&cached&&model==='idle')setup()},[screen,loaded,cached,model])
 function endCapture(){clearInterval(timer.current);clearTimeout(timeout.current);stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;recorder.current=null}
 function resetPhase(){endCapture();busy.current=false;setPhase('idle');setActive(null);setProgress('');setSeconds(0)}
 async function transcribe(blob:Blob,field:Field,id:number){try{setPhase('processing');setProgress('Preparing audio…');const pcm=await decodeAudio(blob);if(cancelFlag.current||operation.current!==id)return;const text=await new Promise<string>((resolve,reject)=>{if(!worker.current){reject(Error('Set up voice recognition first.'));return}pending.current={resolve,reject};worker.current.postMessage({type:'transcribe',pcm:pcm.buffer},[pcm.buffer])});if(cancelFlag.current||operation.current!==id)return;if(!text.trim()){setNotice('No speech detected. Your notes are unchanged.');return}change({[field]:appendText(ref.current[field],text),transcripts:[...ref.current.transcripts,{field,original:text,at:new Date().toISOString()}].slice(-200)});setNotice('Voice notes added. Please review names, numbers and details before exporting.')}catch(e){if(!cancelFlag.current&&operation.current===id)setNotice('Voice capture could not finish: '+(e instanceof Error?e.message:String(e))+' Your notes are unchanged; you can type instead.')}finally{if(operation.current===id)resetPhase()}}
 async function start(field:Field){if(model!=='ready'){setNotice('Set up the English voice pack before recording. You can type now.');return}if(busy.current)return;busy.current=true;cancelFlag.current=false;const id=++operation.current;setNotice('');setActive(field);setPhase('starting');setSeconds(0)
  try{if(!navigator.mediaDevices?.getUserMedia||!('MediaRecorder'in window))throw Error('Microphone recording is unavailable in this browser.');const s=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,channelCount:1}});if(cancelFlag.current||operation.current!==id){s.getTracks().forEach(t=>t.stop());return}stream.current=s
   const mime=['audio/webm;codecs=opus','audio/mp4','audio/webm'].find(t=>MediaRecorder.isTypeSupported(t));const m=new MediaRecorder(s,mime?{mimeType:mime}:undefined);recorder.current=m;const chunks:Blob[]=[]
   m.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};m.onerror=()=>{if(operation.current!==id)return;cancelFlag.current=true;setNotice('Recording interrupted. Your notes are unchanged.');resetPhase()};m.onstop=()=>{if(operation.current!==id)return;endCapture();if(cancelFlag.current){resetPhase();return}void transcribe(new Blob(chunks,{type:m.mimeType||chunks[0]?.type||'audio/webm'}),field,id)}
   s.getAudioTracks().forEach(t=>t.addEventListener('ended',()=>{if(m.state==='recording')m.stop()}));m.start();setPhase('recording');const started=Date.now();timer.current=window.setInterval(()=>setSeconds(Math.floor((Date.now()-started)/1000)),250);timeout.current=window.setTimeout(()=>{if(m.state==='recording')m.stop()},89000)
  }catch(e){if(operation.current!==id)return;resetPhase();setNotice('Could not access your microphone. Check browser permissions, import a voice note, or type. '+(e instanceof Error?e.message:''))}
 }
 function stop(){const r=recorder.current;if(r&&r.state==='recording'){setPhase('processing');r.stop()}}
 function cancel(){cancelFlag.current=true;operation.current++;const r=recorder.current;if(r?.state==='recording')r.stop();if(pending.current){pending.current.reject(Error('Canceled'));pending.current=null;worker.current?.terminate();worker.current=null;setModel('idle');setModelDetail('Voice recognition canceled. Load the saved pack to use it again.')}resetPhase();setNotice('Voice capture canceled. Your notes are unchanged.')}
 function importVoice(field:Field){if(model!=='ready'){setNotice('Set up English voice recognition first.');return}fieldRef.current=field;voiceInput.current?.click()}
 function addVoice(e:React.ChangeEvent<HTMLInputElement>){const f=e.target.files?.[0];e.target.value='';if(!f||busy.current)return;busy.current=true;cancelFlag.current=false;const id=++operation.current;setActive(fieldRef.current);void transcribe(f,fieldRef.current,id)}
 async function addPhotos(e:React.ChangeEvent<HTMLInputElement>){const files=Array.from(e.target.files||[]);e.target.value='';if(photoBusy||!files.length)return;setPhotoBusy(true);try{const room=12-ref.current.photos.length;if(room<=0)throw Error('A report can contain up to 12 photos.');const p=[],failed:string[]=[];for(const f of files.slice(0,room))try{p.push(await storage.photo(f))}catch(e){failed.push(f.name+' ('+(e instanceof Error?e.message:String(e))+')')}if(p.length)change({photos:[...ref.current.photos,...p]});const messages=[];if(failed.length)messages.push('Could not add: '+failed.join(', '));if(files.length>room)messages.push('Only the first '+room+' selected photos were used; a report can contain up to 12.');if(messages.length)setNotice(messages.join(' '))}catch(e){setNotice('Photo not added: '+(e instanceof Error?e.message:String(e)))}finally{setPhotoBusy(false)}}
 function invalidStep(requireWork:boolean){const e=errors(ref.current);const key=['site','author','date',...(requireWork?['completed']:[])].find(k=>e[k]);if(!key)return false;setShowErrors(true);const target=key==='completed'?1:0;setStep(target);setNotice('Complete the highlighted required fields before continuing.');if(step===target)document.getElementById(key)?.focus();else requestAnimationFrame(()=>document.getElementById(key)?.focus());return true}
 function moveStep(next:number){if(busy.current||photoBusy)return;if(next>step&&invalidStep(next>=2))return;setStep(next);setShowErrors(false);setNotice('');window.scrollTo(0,0)}
 function openReview(){if(invalidStep(true))return;setReview(structuredClone(ref.current));setConfirmed(false);setNotice('')}
 function download(){if(!review||!confirmed)return;try{makePdf(review).save(filename(review));setReview(null);setScreen('reports');window.scrollTo(0,0);setNotice('PDF downloaded. Share it through your usual email or messaging app when you’re ready.')}catch(e){setNotice('PDF export failed: '+String(e))}}
 async function share(){if(!review||!confirmed)return;try{const f=new File([makePdf(review).output('blob')],filename(review),{type:'application/pdf'});if(navigator.share&&navigator.canShare?.({files:[f]})){await navigator.share({files:[f],title:'FieldVoice report'});setReview(null);setScreen('reports');window.scrollTo(0,0);setNotice('Share action completed.')}else download()}catch(e){if((e as Error).name!=='AbortError')setNotice('Could not share. Download the PDF instead.')}}
 async function backup(){const stored=await storage.list().catch(()=>null);const records=stored?[...history.filter(r=>unsaved.current.has(r.id)),...stored.filter(r=>!unsaved.current.has(r.id))]:history;if(!records.length){setNotice('No reports to back up yet.');return}let blob:Blob;try{blob=new Blob([JSON.stringify({version:1,reports:records})],{type:'application/json'});if(blob.size>MAX_BACKUP_BYTES)throw Error('too large')}catch{setNotice('Backup not created: reports exceed 400 MB. Export older reports as PDF, then delete them and try again.');return}const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='FieldVoice-local-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);setNotice('Backup downloaded. It contains report text and compressed photos; keep it somewhere private.')}
 async function restoreBackup(e:React.ChangeEvent<HTMLInputElement>){const f=e.target.files?.[0];e.target.value='';if(!f)return;try{if(f.size>MAX_BACKUP_BYTES)throw Error('Backup exceeds 400 MB.');const r=parseBackup(await f.text());await queue.current.catch(()=>{});const current=await storage.list();const existing=new Set(current.map(x=>x.id));const fresh=r.filter(x=>!existing.has(x.id));if(!fresh.length){setNotice('All backup reports already exist; nothing changed.');return}await storage.restore(fresh);await refresh();setNotice('Restored '+fresh.length+' report(s). Existing reports were not overwritten.')}catch(e){setNotice('Backup not restored: '+(e instanceof Error?e.message:String(e)))}}
 const problems=showErrors?errors(report):{}
 const navigable=phase==='idle'&&!photoBusy
 const reports=history.filter(r=>(r.site+' '+r.author+' '+r.date).toLowerCase().includes(search.toLowerCase()))
 const voiceAvailable=model==='ready'||model==='loading'||cached
 const fieldLabel=(key:Field|null)=>FIELDS.find(f=>f.key===key)?.label??''
 function navigate(next:'reports'|'settings'){if(!navigable)return;setScreen(next);setShowErrors(false);setNotice(n=>n.startsWith('Complete the highlighted')?'':n);window.scrollTo(0,0)}
 const dateLabel=(value:string)=>{if(value===localDate())return 'Today';const d=new Date(value+'T12:00:00');return Number.isNaN(d.getTime())?'No date':new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',year:'numeric'}).format(d)}
 const required=(key:'site'|'author'|'date',label:string,placeholder:string,type='text')=>
  <label className="field" htmlFor={key}>
   <span className="field-label">{label}</span>
   <input id={key} type={type} value={report[key]} placeholder={placeholder} onChange={e=>change({[key]:e.target.value})} maxLength={120} required aria-invalid={!!problems[key]} aria-describedby={problems[key]?key+'-error':undefined}/>
   {problems[key]&&<small className="error" id={key+'-error'}>{problems[key]}</small>}
  </label>
 const note=<div className="notice" role="status"><span>{notice}</span><button aria-label="Dismiss message" className="icon-button" onClick={()=>setNotice('')}><Icon name="close"/></button></div>
 const voiceSetup=
  <div className="voice-setup">
   <div><strong>{model==='ready'?'Dictation ready':'Dictation'}</strong><p>{modelDetail}</p></div>
   {model!=='ready'&&<button className="button quiet" onClick={setup} disabled={model==='loading'||!loaded||phase!=='idle'}>{model==='loading'?'Preparing…':cached?'Load voice pack':'Set up voice (35 MB)'}</button>}
  </div>
 const steps=['Visit details','Job notes','Photos']

 return <div className="app">
  <header className="topbar">
   {screen==='reports'
    ?<div className="brand"><img src="./icon.svg" alt="" width="32" height="32"/>FieldVoice</div>
    :<button className="icon-button" aria-label="Back to reports" onClick={()=>navigate('reports')} disabled={!navigable}><Icon name="back" size={24}/></button>}
   {screen==='editor'&&<div className="topbar-title"><strong>{report.site.trim()||'New report'}</strong><small className={saveStatus.startsWith('Save failed')||saveStatus.startsWith('Local storage')?'error':''}>{saveStatus}</small></div>}
   {!online&&<span className="offline">Offline</span>}
   {screen==='reports'&&<button className="icon-button" aria-label="Settings" onClick={()=>navigate('settings')} disabled={!navigable}><Icon name="settings" size={24}/></button>}
  </header>

  <main>
   {notice&&!review&&note}

   {screen==='reports'&&<section className="screen home">
    <h1>Reports</h1>
    {history.length>0&&<label className="search"><Icon name="search"/><input type="search" placeholder="Search site or supervisor" aria-label="Search reports" value={search} onChange={e=>setSearch(e.target.value)}/></label>}
    {!loaded?<p className="empty">Loading reports…</p>
     :reports.length===0?<div className="empty"><h2>{history.length?'No matching reports':'No reports yet'}</h2><p>{history.length?'Try another site or supervisor.':'Dictate or type what was done, add photos, then share a PDF. Everything stays on this device.'}</p></div>
     :<ul className="report-list">{reports.map(r=><li key={r.id}><button className="report-open" onClick={()=>open(r)} disabled={!navigable}>
       <span className="report-site">{r.site||'Untitled report'}</span>
       <span className="report-date">{dateLabel(r.date)}</span>
       <span className="report-meta">{r.author||'No supervisor'}{r.photos.length>0&&` · ${r.photos.length} ${r.photos.length===1?'photo':'photos'}`}{unsaved.current.has(r.id)&&<span className="error"> · Not saved</span>}</span>
      </button></li>)}</ul>}
    <div className="bar"><button className="button primary" onClick={()=>fresh()} disabled={!loaded||!navigable}><Icon name="plus"/>New report</button></div>
   </section>}

   {screen==='editor'&&<section className="screen">
    <nav className="steps" aria-label="Report steps">{steps.map((s,i)=><button key={s} onClick={()=>moveStep(i)} aria-current={step===i?'step':undefined} disabled={!navigable}>{s}</button>)}</nav>
    <h1>{steps[step]}</h1>
    <fieldset disabled={!loaded}>
     {step===0&&<>
      {required('site','Site name','North Plaza')}
      {required('author','Supervisor','Alex Morgan')}
      {required('date','Visit date','','date')}
      {history.some(h=>h.id===report.id)&&<div className="report-actions">
       {report.site.trim()&&<button className="button text" onClick={()=>fresh(true)} disabled={!navigable}>New report for this site</button>}
       <button className="button text danger" onClick={()=>deleteReport(report)} disabled={!navigable}>Delete report</button>
      </div>}
     </>}
     {step===1&&<>
      {model!=='ready'&&voiceSetup}
      {FIELDS.map(f=><div className={'field '+(active===f.key?'recording':'')} key={f.key}>
       <label className="field-label" htmlFor={f.key}>{f.label}</label>
       <textarea id={f.key} rows={3} value={report[f.key]} placeholder={f.hint} onChange={e=>change({[f.key]:e.target.value})} maxLength={20000} aria-invalid={!!problems[f.key]} aria-describedby={problems[f.key]?f.key+'-error':undefined}/>
       {problems[f.key]&&<small className="error" id={f.key+'-error'}>{problems[f.key]}</small>}
       {voiceAvailable&&<div className="voice-actions">
        <button className="button voice" aria-label={'Dictate '+f.label} onClick={()=>start(f.key)} disabled={!navigable||model!=='ready'}><Icon name="mic" size={22}/>Dictate</button>
        <button className="button quiet" aria-label={'Import voice note for '+f.label} onClick={()=>importVoice(f.key)} disabled={!navigable||model!=='ready'}><Icon name="upload"/>Audio file</button>
       </div>}
      </div>)}
     </>}
     {step===2&&<>
      <p className="lead">Optional, up to 12. Location and other photo metadata is removed.</p>
      <div className="photos">
       {report.photos.map((p,i)=><div className="photocard" key={p.id}>
        <img src={p.data} alt={p.caption||'Photo '+(i+1)}/>
        <button className="icon-button remove" aria-label={'Remove photo '+(i+1)} onClick={()=>change({photos:ref.current.photos.filter(q=>q.id!==p.id)})}><Icon name="close"/></button>
        <input aria-label={'Caption for photo '+(i+1)} placeholder="Add a caption" maxLength={2000} value={p.caption} onChange={e=>change({photos:ref.current.photos.map(q=>q.id===p.id?{...q,caption:e.target.value}:q)})}/>
       </div>)}
       {report.photos.length<12&&<label className={'photo-add '+(navigable?'':'disabled')}><Icon name="camera" size={28}/>{photoBusy?'Adding photos…':'Add photos'}<input className="visually-hidden" type="file" accept="image/*" multiple onChange={addPhotos} disabled={!navigable}/></label>}
      </div>
     </>}
    </fieldset>
    <div className="bar">
     {phase!=='idle'?<div className="recorder">
       <div role="status"><strong>{fieldLabel(active)}</strong><span className={phase==='recording'?'timer':''}>{phase==='recording'?Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'):phase==='starting'?'Waiting for microphone…':progress||'Processing…'}</span></div>
       <button className="button quiet" onClick={cancel}>Cancel</button>
       {phase==='recording'&&<button className="button stop" onClick={stop}><Icon name="stop"/>Stop</button>}
      </div>
      :step<2?<button className="button primary" onClick={()=>moveStep(step+1)} disabled={!loaded||!navigable}>Continue to {step===0?'notes':'photos'}</button>
      :<button className="button primary" onClick={openReview} disabled={!loaded||!navigable}>Review report</button>}
    </div>
   </section>}

   {screen==='settings'&&<section className="screen settings">
    <h1>Settings</h1>
    <h2>Dictation</h2>
    {voiceSetup}
    <h2>Your data</h2>
    <p>Reports and photos are stored only on this device. Clearing browser data deletes them, so back up regularly.</p>
    <div className="settings-actions">
     <button className="button quiet" onClick={backup} disabled={!loaded||!navigable}><Icon name="download"/>Back up reports</button>
     <label className={'button quiet '+(navigable?'':'disabled')}><Icon name="upload"/>Restore backup<input type="file" accept=".json,application/json" onChange={restoreBackup} disabled={!navigable} className="visually-hidden"/></label>
    </div>
    <p className="hint">Restoring adds missing reports and never overwrites existing ones.</p>
    <h2>Working offline</h2>
    <p>{offlineShell?'The app is saved on this device and opens without a connection.':'The app is not saved for offline use yet. Keep it open while connected.'}</p>
    <p><strong>iPhone:</strong> in Safari, tap Share, then Add to Home Screen. <strong>Android:</strong> use Install app or Add to Home screen in the browser menu. The installed app may need its own voice setup.</p>
   </section>}
  </main>

  <input ref={voiceInput} hidden type="file" accept="audio/*,video/mp4,.wav,.m4a,.webm" onChange={addVoice}/>

  {review&&<dialog className="review" aria-labelledby="review-title" ref={el=>{if(el&&!el.open)el.showModal()}} onCancel={e=>{if(e.target!==e.currentTarget)return;e.preventDefault();setReview(null)}}>
   <div className="review-head"><h1 id="review-title">Review report</h1><button className="icon-button" aria-label="Close review" onClick={()=>setReview(null)}><Icon name="close" size={24}/></button></div>
   <div className="review-body">
    <h2>{review.site}</h2>
    <p>{review.author}, {dateLabel(review.date)==='Today'?'today':dateLabel(review.date)} ({review.date})</p>
    <dl>{FIELDS.map(f=><div key={f.key}><dt>{f.label}</dt><dd className={review[f.key].trim()?'':'missing'}>{review[f.key].trim()||'Not provided'}</dd></div>)}</dl>
    {review.photos.length>0&&<div className="photos">{review.photos.map((p,i)=><figure key={p.id}><img src={p.data} alt={p.caption||'Photo '+(i+1)}/><figcaption className={p.caption?'':'missing'}>{p.caption||'No caption'}</figcaption></figure>)}</div>}
   </div>
   <div className="review-foot">
    {notice&&note}
    <label className="confirm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>I checked these details and photos.</label>
    <div className="review-actions"><button className="button quiet" onClick={share} disabled={!confirmed}>Share</button><button className="button primary" onClick={download} disabled={!confirmed}><Icon name="download"/>Download PDF</button></div>
   </div>
  </dialog>}
 </div>
}
createRoot(document.getElementById('root')!).render(<App/>)
if(import.meta.env.PROD&&'serviceWorker'in navigator)navigator.serviceWorker.register(new URL('sw.js',document.baseURI),{scope:'./'}).catch(console.warn)
