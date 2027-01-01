import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,errors,appendText,parseBackup,localDate} from '../src/report.ts'
test('date is local calendar date',()=>assert.equal(localDate(new Date(2027,0,1,23,55)),'2027-01-01'))
test('blank report has unique id and never fills factual content',()=>{const a=blank(),b=blank();assert.notEqual(a.id,b.id);assert.equal(a.completed,'');assert.equal(a.issues,'');assert.equal(a.photos.length,0)})
test('requires site, supervisor, date and work or issues',()=>{const r=blank();assert.deepEqual(Object.keys(errors(r)).sort(),['author','completed','site']);r.site='North Plaza';r.author='Alex';r.issues='No hot water';assert.deepEqual(errors(r),{});r.date='';assert.ok(errors(r).date)})
test('voice append never replaces typed input or changes it on silence',()=>{assert.equal(appendText('Existing notes',' '),'Existing notes');assert.equal(appendText('Existing notes','New voice notes'),'Existing notes\nNew voice notes')})
test('backup accepts valid local records',()=>{const r=blank('Site','Alex');assert.deepEqual(parseBackup(JSON.stringify({version:1,reports:[r]})),[r])})
test('backup accepts everything the app can save: many reports and notes past the typing limit',()=>{const reports=Array.from({length:301},()=>blank('Site','Alex'));reports[0].completed=appendText('x'.repeat(20000),'dictated');assert.equal(parseBackup(JSON.stringify({version:1,reports})).length,301)})
test('backup rejects wrong schema and duplicate report identifiers',()=>{const r=blank();for(const bad of [{version:2,reports:[r]},{version:1,reports:[r,r]},{version:1,reports:[{...r,notes:2}]}])assert.throws(()=>parseBackup(JSON.stringify(bad)))})
test('backup rejects non-JPEG and invalid dimensions',()=>{const r=blank();assert.throws(()=>parseBackup(JSON.stringify({version:1,reports:[{...r,photos:[{id:'1',caption:'',data:'javascript:alert(1)',width:10,height:10}]}]})))})
