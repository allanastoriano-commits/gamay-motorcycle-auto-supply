import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const source=fs.readFileSync('index.html','utf8');
const module=source.slice(source.indexOf('const MAS_GCASH=(()=>{'),source.indexOf('const masAnnouncement=setupMasAnnouncement();'))+'\n;globalThis.gcash=MAS_GCASH;';
const elements=new Map();
function node(tag='div'){
 const hidden=new Set();return {tag,value:'',checked:false,textContent:'',disabled:false,children:[],handlers:{},className:'',classList:{toggle(c,v){v?hidden.add(c):hidden.delete(c)},contains(c){return hidden.has(c)}},append(...children){this.children.push(...children)},replaceChildren(...children){this.children=children},removeAttribute(key){delete this[key]},addEventListener(evt,fn){this.handlers[evt]=fn},focus(){this.focused=true}}
}
const get=id=>{if(!elements.has(id))elements.set(id,node());return elements.get(id)};
let auth=true,online=true,allowed=true,current='store',patches=[],copied='';
const testImage='data:image/png;base64,AA=='; // mock data only, cannot be used as payment QR
let row={enabled:false,cash_in:false,cash_out:false,service_fees:'',service_hours:'',service_location:'',account_name_1:'',account_number_1:'',account_qr_1:''};
class Reader{readAsDataURL(file){this.result=file.data;queueMicrotask(()=>this.onload())}}
class MockImage{naturalWidth=300;naturalHeight=300;set src(v){queueMicrotask(()=>this.onload())}}
const ctx=vm.createContext({document:{getElementById:get,createElement:node,hidden:false,addEventListener(){}},navigator:{clipboard:{writeText:async n=>{copied=n}}},FileReader:Reader,Image:MockImage,setInterval(){},tableGet:async(path,admin)=>{if(!online)throw Error('offline');return admin?(auth?[row]:[]):(row.enabled?[row]:[])},tableWrite:async(path,method,payload,admin)=>{assert.ok(admin&&auth);assert.equal(method,'PATCH');patches.push(payload);row={...row,...payload};return [row]},ensureAdminSession:async()=>auth,show:async id=>{current=id},activeNavigationPage:()=>current,navCanLeave:()=>allowed,navClearDraft(){}});
vm.runInContext(module,ctx);
const settle=()=>new Promise(r=>setImmediate(r));
const save=()=>get('gcashSave').handlers.click();
const input=(id,value)=>{get(id).value=value;get(id).handlers.input?.()};
const check=(id,value)=>{get(id).checked=value;get(id).handlers.input?.()};
assert.equal(get('gcashFields').disabled,true);
await ctx.gcash.open();await settle();
assert.equal(current,'gcashPage');assert.equal(get('gcashPaySection').classList.contains('hidden'),true);
await ctx.gcash.inquire();assert.equal(current,'inquiryPage');assert.match(get('chatInput').value,/GCash services/);
get('chatInput').value='customer draft';await ctx.gcash.inquire();assert.equal(get('chatInput').value,'customer draft');
allowed=false;await ctx.gcash.open();assert.equal(current,'inquiryPage');allowed=true;
auth=false;await ctx.gcash.fill();assert.equal(get('gcashFields').disabled,true);await save();assert.equal(patches.length,0);
auth=true;await ctx.gcash.fill();assert.equal(get('gcashFields').disabled,false);
input('gcashName1','TEST recipient A');input('gcashNumber1','invalid');check('gcashEnabled',true);check('gcashCashIn',true);check('gcashConfirm',true);await save();assert.match(get('gcashAdminStatus').textContent,/valid Philippine mobile/);assert.equal(patches.length,0);
input('gcashNumber1','+63 912 345 6789');input('gcashName2','TEST recipient B');input('gcashNumber2','09123456789');check('gcashConfirm',true);await save();assert.match(get('gcashAdminStatus').textContent,/duplicate/);
input('gcashNumber2','');await save();assert.match(get('gcashAdminStatus').textContent,/recipient name and a number or QR/);
get('gcashFile2').handlers.change({target:{files:[{type:'image/svg+xml',size:10,data:'data:image/svg+xml;base64,AA=='}]}});await settle();assert.match(get('gcashQrNote2').textContent,/Choose a PNG/);
get('gcashFile2').handlers.change({target:{files:[{type:'image/png',size:20,data:testImage}]}});await settle();assert.equal(get('gcashPreview2').src,testImage);
input('gcashName2','TEST revised name');assert.equal(get('gcashPreview2').classList.contains('hidden'),true);assert.match(get('gcashQrNote2').textContent,/Recipient changed/);
get('gcashFile2').handlers.change({target:{files:[{type:'image/png',size:20,data:testImage}]}});await settle();
await save();assert.match(get('gcashAdminStatus').textContent,/confirm the authorized/);
check('gcashConfirm',true);await save();assert.equal(patches.length,1);assert.equal(row.account_number_1,'09123456789');assert.equal(row.account_number_2,'');assert.equal(row.account_qr_2,testImage);
assert.equal(get('gcashPublicAccounts').children.length,2);assert.equal(get('gcashPaySection').classList.contains('hidden'),false);
let card=get('gcashPublicAccounts').children[0];let actions=card.children.find(x=>x.className==='gcash-actions');let copy=actions.children.find(x=>x.tag==='button');await copy.handlers.click();await settle();assert.equal(copied,'09123456789');
online=false;await ctx.gcash.open();await settle();assert.equal(get('gcashPublicAccounts').children.length,0);online=true;
await get('gcashHide').handlers.click();assert.equal(row.enabled,false);assert.equal(get('gcashPaySection').classList.contains('hidden'),true);assert.equal(get('gcashPublicAccounts').children.length,0);
ctx.gcash.clearAdmin();assert.equal(get('gcashFields').disabled,true);assert.equal(get('gcashName1').value,'');
assert.match(source,/label:'GCash Services',group:'__financial__'/);assert.match(source,/'cashWithdrawalPage','gcashPage'\].forEach/);assert.match(fs.readFileSync('service-worker.js','utf8'),/mas_gcash_service_settings/);
assert.match(fs.readFileSync('financial-services-setup.sql','utf8'),/gcash_public_enabled[\s\S]*?using \(id=1 and enabled\)/);
console.log('PASS: GCash hidden defaults, navigation and inquiry draft, admin permission, invalid and duplicate number validation, QR-only account, upload type rejection, recipient-change QR removal, publication confirmation, copy, hide, offline fallback, logout, search wiring and cache bypass. No live requests.');
