import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const index=fs.readFileSync('index.html','utf8');
const script=index.match(/<script>\s*(\/\* Separate app identity;[\s\S]*?)<\/script>/)[1];
const original=JSON.parse(fs.readFileSync('manifest.json','utf8'));
const owner=JSON.parse(fs.readFileSync('admin-manifest.json','utf8'));
const base='https://allanastoriano-commits.github.io/gamay-motorcycle-auto-supply/';
assert.equal(new URL(original.start_url,base+'manifest.json').href,base);
assert.equal(new URL(owner.start_url,base+'admin-manifest.json').href,base+'?admin=1');
assert.notEqual(new URL(owner.id,base).href,base);
assert.equal(owner.short_name,'Gamay Admin');
assert.deepEqual(owner.icons,original.icons);
for(const icon of owner.icons)assert.ok(fs.existsSync(icon.src),icon.src);
function load(search,standalone=false){
 const handlers={},sections=Array.from({length:2},()=>{const button={hidden:true};return {hidden:true,button,querySelector:()=>button}});
 const apple={content:'Gamay Auto Supply'},manifest={attrs:{},setAttribute(k,v){this.attrs[k]=v}};
 const document={title:'Gamay Sales & Services',head:{appendChild(node){assert.equal(node,manifest)}},createElement:()=>manifest,querySelector:()=>apple,querySelectorAll:()=>sections,addEventListener:(n,fn)=>handlers[n]=fn};
 const window={matchMedia:()=>({matches:standalone}),addEventListener:(n,fn)=>handlers[n]=fn};
 vm.runInNewContext(script,{document,window,navigator:{},location:{search},URLSearchParams});
 handlers.DOMContentLoaded();
 let prompted=0,prevented=0;
 return {manifest,document,apple,sections,api:window.GamayAdminInstall,handlers,event(outcome='dismissed'){return {preventDefault(){prevented++},prompt:async()=>{prompted++},userChoice:Promise.resolve({outcome})}},counts:()=>({prompted,prevented})}
}
const customer=load('');
assert.equal(customer.manifest.attrs.href,'./manifest.json');assert.equal(customer.document.title,'Gamay Sales & Services');assert.ok(customer.sections.every(s=>s.hidden));
customer.handlers.beforeinstallprompt(customer.event());assert.deepEqual(customer.counts(),{prompted:0,prevented:0});
const admin=load('?admin=1');
assert.equal(admin.manifest.attrs.href,'./admin-manifest.json');assert.equal(admin.document.title,'Gamay Admin');assert.equal(admin.apple.content,'Gamay Admin');assert.ok(admin.sections.every(s=>!s.hidden&&s.button.hidden));
admin.handlers.beforeinstallprompt(admin.event());assert.ok(admin.sections.every(s=>!s.hidden&&!s.button.hidden));await admin.api.install();assert.deepEqual(admin.counts(),{prompted:1,prevented:1});assert.ok(admin.sections.every(s=>!s.hidden&&s.button.hidden));
admin.handlers.beforeinstallprompt(admin.event('accepted'));await admin.api.install();assert.ok(admin.sections.every(s=>s.hidden));
admin.api.leave();assert.equal(admin.manifest.attrs.href,'./manifest.json');assert.equal(admin.document.title,'Gamay Sales & Services');assert.ok(admin.sections.every(s=>s.hidden));
const standalone=load('?admin=1',true);assert.ok(standalone.api.isOwnerStandalone());assert.ok(standalone.sections.every(s=>s.hidden));standalone.api.leave();assert.equal(standalone.manifest.attrs.href,'./admin-manifest.json');
assert.equal((index.match(/data-owner-install hidden/g)||[]).length,2);
assert.match(index,/id='adminLoginPage'[\s\S]*?data-owner-install hidden[\s\S]*?<\/main>/);
assert.match(index,/id='adminSessionPanel'[\s\S]*?data-owner-install hidden[\s\S]*?id='adminProtected'/);
assert.match(index,/location.replace\(window.GamayAdminInstall\?\.isOwnerStandalone\(\)&&ownerEntryRequested\(\)/);
const sw=fs.readFileSync('service-worker.js','utf8');assert.match(sw,/admin-manifest.json/);assert.match(sw,/gamay-sales-v\d+\.\d+\.\d+-[a-z0-9-]+/);assert.match(sw,/headers.has\('Authorization'\)/);
console.log('PASS: distinct manifest identity/start URLs; public manifest unchanged; both PNG icons exist; owner-only install options; simulated prompt dismissal/acceptance; standalone retention; Home resets browser identity; SW assets/auth cache bypass. Device-level installation pending.');
