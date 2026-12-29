const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.env.GSS_TEST_ROOT||path.join(__dirname,'..');
const schoolA={id:'999991',name:'SAMPLE ALPHA SCHOOL',district:'District A'},schoolB={id:'999992',name:'SAMPLE BETA SCHOOL',district:'District B'},schoolC={id:'999993',name:'EMPTY SCHOOL',district:'District C'};
const accounts={schools:[schoolA,schoolB,schoolC],members:[{school_id:schoolA.id,email:'alpha@example.test',active:true,has_password:true},{school_id:schoolB.id,email:'beta@example.test',active:false,has_password:true}],licenses:{[schoolA.id]:{status:'trial',expiresAt:Date.now()+86400000}}};
const req={id:'REQ-ALPHA',school:schoolA,year:2026,fund:'MOOE',purpose:'Sample paper',status:'Draft',totalCents:10000,items:[{description:'Paper',unit:'ream',quantity:1,estimateCents:10000}],documents:{PR:'Purchase Request',BILL:'Billing Statement'}};
const bill={...req,id:'BILL-ALPHA',purpose:'Sample Internet Billing',docs:{billing:{number:'B-1',quarter:1}}};
const other={...req,id:'REQ-BETA',school:schoolB,purpose:'Sample beta supplies'};
const dataFixture={requests:[req,bill,other],audit:[],schoolPersonnel:{},documents:req.documents,license:{status:'trial',expiresAt:Date.now()+86400000}};
function sandbox(file,owner=true){
 const html=fs.readFileSync(path.join(root,file),'utf8'),source=html.match(/<script>([\s\S]*?)<\/script>/)[1];
 assert.doesNotThrow(()=>new vm.Script(source));
 const store=new Map(),calls=[];
 class Element{
  constructor(id=''){this.id=id;this.value='';this.textContent='';this.style={};this.classList={remove(){},toggle(){}};this.dataset={};this.children=[];this._html=''}
  set innerHTML(s){this._html=s;this.children=[];for(const m of s.matchAll(/<(?:button|input|div|section|select|form|span|h2)[^>]*>/g)){const t=m[0];const id=t.match(/\sid="([^"]+)"/)?.[1];const attrs=[...t.matchAll(/\sdata-([\w-]+)="([^"]*)"/g)];if(!id&&!attrs.length)continue;const e=new Element(id);for(const a of attrs)e.dataset[a[1].replace(/-([a-z])/g,(_,x)=>x.toUpperCase())]=a[2];if(id)store.set(id,e);this.children.push(e)}}
  get innerHTML(){return this._html}
  querySelectorAll(sel){const keys=[...sel.matchAll(/\[data-([\w-]+)\]/g)].map(m=>m[1].replace(/-([a-z])/g,(_,x)=>x.toUpperCase()));return this.children.flatMap(e=>[e,...e.querySelectorAll(sel)]).filter(e=>keys.some(k=>Object.hasOwn(e.dataset,k)))}
  removeAttribute(){}
 }
 for(const id of ['app','message','headerActions'])store.set(id,new Element(id));
 const c=vm.createContext({console,URL,Intl,Date,document:{getElementById:id=>store.get(id)||null,body:{classList:{remove(){},toggle(){}}},addEventListener(){}},window:{addEventListener(){}},location:{href:'https://example.test/school-procurement.html'+(owner?'?owner=1&schools=1':'?schools=1')},sessionStorage:{getItem:()=>null,removeItem(){},setItem(){}},fixture:structuredClone(dataFixture),accountsFixture:structuredClone(accounts),calls});
 vm.runInContext(source.replace(/\binit\(\);\s*$/,'')+';globalThis.testAPI={init,render,monitorOpen,drawSchoolMonitor,monitorBackFrom,ownerMonitoringAllowed,monitorRecords};',c);
 function run(s){return vm.runInContext(s,c)}
 run("api=async(path)=>{calls.push(path);if(path==='/api/accounts')return accountsFixture;if(path==='/api/data')return fixture;throw Error('unexpected endpoint '+path)};setHeader=()=>{};resetPreviewPanel=()=>{};notice=()=>{};detail=()=>{globalThis.detailRequest=current.id;globalThis.detailDoc=selectedDoc};personnelPage=()=>{globalThis.personnelId=monitorSchoolId};dashboard=()=>{globalThis.sawDashboard=true};");
 return {c,run,store,calls,html};
}
const tick=()=>new Promise(r=>setImmediate(r));
for(const file of ['school-procurement.html','school-procurement-billing-pilot.html']){
 test(file+' admin directory and selected-school operations',async()=>{
  const {run,store,calls}=sandbox(file);
  run("session={role:'admin'};monitorOpen()");await tick();
  assert.deepEqual(calls,['/api/accounts','/api/data']);
  assert.match(store.get('monitorSchools').innerHTML,/SAMPLE ALPHA SCHOOL/);assert.match(store.get('monitorSchools').innerHTML,/SAMPLE BETA SCHOOL/);assert.match(store.get('monitorSchools').innerHTML,/EMPTY SCHOOL/);
  store.get('monitorSearch').value='beta';store.get('monitorSearch').oninput();assert.doesNotMatch(store.get('monitorSchools').innerHTML,/ALPHA/);assert.match(store.get('monitorSchools').innerHTML,/BETA/);
  store.get('monitorContent').querySelectorAll('[data-monitor-school]').find(e=>e.dataset.monitorSchool===schoolB.id).onclick();
  assert.match(store.get('monitorContent').innerHTML,/REQ-BETA/);assert.doesNotMatch(store.get('monitorContent').innerHTML,/REQ-ALPHA|alpha@example.test/);assert.match(store.get('monitorContent').innerHTML,/Suspended/);
  store.get('monitorBack').onclick();store.get('monitorContent').querySelectorAll('[data-monitor-school]').find(e=>e.dataset.monitorSchool===schoolC.id).onclick();assert.match(store.get('monitorContent').innerHTML,/No saved transactions for this school yet/);
  store.get('monitorBack').onclick();store.get('monitorContent').querySelectorAll('[data-monitor-school]').find(e=>e.dataset.monitorSchool===schoolA.id).onclick();assert.match(store.get('monitorContent').innerHTML,/REQ-ALPHA/);assert.match(store.get('monitorContent').innerHTML,/BILL-ALPHA/);assert.doesNotMatch(store.get('monitorContent').innerHTML,/REQ-BETA|beta@example.test/);
  const open=store.get('monitorContent').querySelectorAll('[data-monitor-request]').find(e=>e.dataset.monitorRequest==='REQ-ALPHA');open.onclick();
  assert.equal(run('detailRequest'),'REQ-ALPHA');assert.equal(run('session.role'),'admin');assert.equal(run('monitorBackFrom("transaction")'),true);await tick();
  const preview=store.get('monitorContent').querySelectorAll('[data-monitor-bill]')[0];preview.onclick();assert.equal(run('detailRequest'),'BILL-ALPHA');assert.equal(run('detailDoc'),'BILL');assert.equal(run('monitorBackFrom("transaction")'),true);await tick();
  store.get('monitorPersonnel').onclick();assert.equal(run('personnelId'),schoolA.id);assert.equal(run('monitorBackFrom("personnel")'),true);await tick();assert.match(store.get('monitorContent').innerHTML,/SAMPLE ALPHA SCHOOL/);
  assert.ok(calls.every(p=>p==='/api/accounts'||p==='/api/data'));assert.equal(run('session.role'),'admin');
 });
 test(file+' school and mismatched roles cannot access monitoring',()=>{
  for(const owner of [false,true]){const {run,calls}=sandbox(file,owner);
   run("session={role:'school',school:fixture.requests[0].school};data=fixture;monitorOpen('999992')");
   assert.equal(run('ownerMonitoringAllowed()'),false);assert.equal(calls.length,0);assert.doesNotMatch(run('nav()'),/monitorNav/);
   run("screen='schoolMonitor';schoolMonitor()");assert.equal(run('screen'),'list');assert.equal(calls.length,0);
  }
 });
 test(file+' direct owner entry loads the registered-school directory',async()=>{
  const {run,calls,store}=sandbox(file);
  run("credentials={access_token:'fake'};api=async(path)=>{calls.push(path);if(path==='/api/session')return {role:'admin'};if(path==='/api/accounts')return accountsFixture;if(path==='/api/data')return fixture;throw Error('unexpected')};");await run('init()');await tick();assert.match(store.get('monitorSchools').innerHTML,/SAMPLE ALPHA SCHOOL/);assert.deepEqual(calls,['/api/session','/api/accounts','/api/data']);
 });
 test(file+' direct entry checks server role before opening monitor',async()=>{
  const {run,calls}=sandbox(file);
  run("credentials={access_token:'fake'};api=async(path)=>{calls.push(path);return {role:'school',school:fixture.requests[0].school}};showLogin=()=>{globalThis.loginShown=true};");
  await run('init()');assert.equal(run('loginShown'),true);assert.deepEqual(calls,['/api/session']);
 });
}
test('GSS admin shortcut is contained in existing protected admin section',()=>{
 const h=fs.readFileSync(path.join(root,'index.html'),'utf8');assert.match(h,/<div id='adminProtected' class='hidden'><div class='panel'[^>]*>.*?href='\.\/school-procurement\.html\?owner=1&amp;schools=1'>MONITOR REGISTERED SCHOOLS<\/a>/s);assert.equal((h.match(/MONITOR REGISTERED SCHOOLS/g)||[]).length,1);
});
