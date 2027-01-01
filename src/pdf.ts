import {jsPDF} from 'jspdf'
import regular from './fonts/DejaVuSans.ttf?inline'
import bold from './fonts/DejaVuSans-Bold.ttf?inline'
import {FIELDS, type Report} from './report'
export function makePdf(r:Report){
 const doc=new jsPDF({unit:'mm',format:'a4'});const margin=18,width=174;let y=22
 doc.addFileToVFS('DejaVuSans.ttf',regular.split(',')[1]);doc.addFont('DejaVuSans.ttf','DejaVu','normal');doc.addFileToVFS('DejaVuSans-Bold.ttf',bold.split(',')[1]);doc.addFont('DejaVuSans-Bold.ttf','DejaVu','bold');
 const navy=[16,54,50] as const,grey=[75,93,88] as const
 const check=(need:number)=>{if(y+need>276){doc.addPage();y=22}}
 doc.setFont('DejaVu','bold');doc.setFontSize(23);doc.setTextColor(...navy);doc.text('FieldVoice',margin,y);y+=10
 doc.setFontSize(15);doc.text('Daily site report',margin,y);y+=9
 const wrap=(label:string,text:string)=>{
  check(18);doc.setFont('DejaVu','bold');doc.setFontSize(11);doc.setTextColor(...navy);doc.text(label,margin,y);y+=6
  doc.setFont('DejaVu','normal');doc.setFontSize(11);doc.setTextColor(30,40,37)
  const lines=doc.splitTextToSize(text.trim()||'Not provided',width) as string[]
  for(const line of lines){check(6);doc.text(line,margin,y);y+=5.5}y+=5
 }
 wrap('Site',r.site);wrap('Supervisor',r.author);wrap('Visit date',r.date)
 doc.setDrawColor(190,211,203);doc.line(margin,y,192,y);y+=9
 for(const f of FIELDS)wrap(f.label,r[f.key])
 for(let i=0;i<r.photos.length;i++){const p=r.photos[i];const w=Math.min(width,130),desiredH=Math.min(100,w*p.height/p.width);check(34+Math.min(55,desiredH));const h=Math.min(desiredH,276-y-34),iw=Math.min(w,h*p.width/p.height);doc.setFont('DejaVu','bold');doc.setFontSize(11);doc.setTextColor(...navy);doc.text('Evidence '+(i+1),margin,y);y+=6;doc.addImage(p.data,'JPEG',margin,y,iw,h);y+=h+6;wrap('Caption',p.caption)}
 const n=doc.getNumberOfPages();for(let i=1;i<=n;i++){doc.setPage(i);doc.setFont('DejaVu','normal');doc.setFontSize(9);doc.setTextColor(...grey);doc.text('Reviewed report · '+r.date,margin,288);doc.text(i+' / '+n,192,288,{align:'right'})}
 return doc
}
export function filename(r:Report){return ('FieldVoice-'+r.site.trim().replace(/[^a-zA-Z0-9]+/g,'-').slice(0,60)+'-'+r.date).replace(/-+/g,'-')+'.pdf'}
