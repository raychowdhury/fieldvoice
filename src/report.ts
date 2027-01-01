export const FIELDS = [
  {key:'completed', label:'Work completed', hint:'What tasks did your team finish?'},
  {key:'issues', label:'Issues found', hint:'What needs attention? Enter “None” if there were no issues.'},
  {key:'followup', label:'Follow-up actions', hint:'What should happen next?'},
  {key:'notes', label:'Additional notes', hint:'Anything else the office should know?'},
] as const
export type Field = typeof FIELDS[number]['key']
export type Photo = {id:string; data:string; caption:string; width:number; height:number}
export type Fragment = {field:Field; original:string; at:string}
export type Report = {
 id:string; site:string; author:string; date:string; completed:string; issues:string;
 followup:string; notes:string; photos:Photo[]; transcripts:Fragment[]; updated:string;
}
export function localDate(d=new Date()) { return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-') }
export function blank(site='',author=''):Report {return {id:crypto.randomUUID(),site,author,date:localDate(),completed:'',issues:'',followup:'',notes:'',photos:[],transcripts:[],updated:new Date().toISOString()}}
export function errors(r:Report) {const e:Record<string,string>={};if(!r.site.trim())e.site='Enter a site name.';if(!r.author.trim())e.author='Enter the supervisor name.';if(!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||Number.isNaN(Date.parse(r.date))||new Date(r.date+'T00:00:00Z').toISOString().slice(0,10)!==r.date)e.date='Choose a visit date.';if(!r.completed.trim()&&!r.issues.trim())e.completed='Enter completed work or an issue.';return e}
export function appendText(existing:string, recognized:string) {const t=recognized.trim();return t?(existing.trim()?existing.trimEnd()+'\n'+t:t):existing}
// Must accept anything the app itself can save: dictation can push a note past the 20,000-character typing limit.
const isText=(v:unknown,max=1_000_000):v is string=>typeof v==='string'&&v.length<=max
export const MAX_BACKUP_BYTES=400*1024*1024
export function parseBackup(text:string):Report[] {
 const data=JSON.parse(text); if(data?.version!==1||!Array.isArray(data.reports))throw Error('Unsupported FieldVoice backup.')
 const ids=new Set<string>()
 for(const r of data.reports) {
  if(!r||!isText(r.id,80)||!/^[a-zA-Z0-9-]+$/.test(r.id)||ids.has(r.id)||!['site','author','date','completed','issues','followup','notes','updated'].every(k=>isText(r[k]))||!Array.isArray(r.photos)||r.photos.length>12||!Array.isArray(r.transcripts)||r.transcripts.length>200||Number.isNaN(Date.parse(r.updated)))throw Error('Invalid report in backup.')
  ids.add(r.id)
  const photoIds=new Set<string>()
  for(const p of r.photos) {if(!p||!isText(p.id,80)||photoIds.has(p.id)||!isText(p.caption,2000)||!isText(p.data,2500000)||!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p.data)||!Number.isInteger(p.width)||!Number.isInteger(p.height)||p.width<1||p.height<1||p.width>1600||p.height>1600)throw Error('Invalid photo in backup.');photoIds.add(p.id)}
  for(const f of r.transcripts)if(!f||!FIELDS.some(x=>x.key===f.field)||!isText(f.original)||!isText(f.at,80))throw Error('Invalid transcript in backup.')
 }
 return data.reports as Report[]
}
