const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=process.env.GSS_TEST_ROOT||path.resolve(__dirname,'..');
const primary=fs.readFileSync(path.join(root,'school-procurement.html'),'utf8');
const pilot=fs.readFileSync(path.join(root,'school-procurement-billing-pilot.html'),'utf8');
test('regular and original billing-pilot URLs use identical synchronized source',()=>{
 assert.equal(primary,pilot);
 assert.match(primary,/v1\.3\.6/);
 assert.match(primary,/id="monitorNav"/);
 assert.match(primary,/id="billingNav"/);
 assert.match(primary,/Separate Internet Services and Mobile Load billing statements/);
 assert.doesNotThrow(()=>new vm.Script(primary.match(/<script>([\s\S]*?)<\/script>/)[1]));
});
const body=primary.slice(primary.indexOf('const BILL_PREFIX='),primary.indexOf('function billingNew()'));
const c=vm.createContext({});vm.runInContext("const isFuel=r=>r?.supplierId==='mcloi';"+body,c);
const {billingCharge,normalizeBillingRows,billingAmounts,billingDraft}=vm.runInContext('({billingCharge,normalizeBillingRows,billingAmounts,billingDraft})',c);
const plain=v=>JSON.parse(JSON.stringify(v));
const row=(qty,rate,unit='month',ref='')=>({qty,rate,unit,ref});
const empty=()=>row('','','month');
const school={id:'999991'};
const draft=(rows,kind='internet')=>billingDraft({kind,year:2026,quarter:'1',number:'TEST-BILL-001',date:'2026-03-31',fund:'MOOE',rows},school,[]);
test('blank and explicit zero values represent no billing regardless of the other valid field',()=>{
 for(const [qty,rate] of [['',''],['0','0'],['1','0'],['1','0.00'],['0','1500'],['','1500'],['1',''],[0,1500],[1,0],[0,0]])assert.deepEqual(plain(billingCharge(row(qty,rate))),{quantity:0,cents:0,amount:0},'quantity='+qty+', rate='+rate);
 assert.equal(billingCharge(row('1','1500.00')).amount,150000);
});
test('one disconnected month is accepted: January and March only',()=>{
 const b=draft([row('1','1500'),empty(),row('1','0.00'),empty(),row('1','1500'),empty()]);
 assert.equal(b.request.items.length,2);
 assert.ok(b.request.items.every(x=>x.quantity===1&&x.estimateCents===150000));
 assert.match(b.request.items[0].description,/January/);assert.match(b.request.items[1].description,/March/);
 assert.equal(b.billing.rows[2].qty,'');assert.equal(b.billing.rows[2].rate,'');
 assert.deepEqual(plain(billingAmounts(b.billing)),{total:300000,due:300000,count:2});
});
test('two disconnected months are accepted, leaving only a single billed month',()=>{
 const b=draft([row('0','1500'),empty(),row('',''),empty(),row('1','999.50'),empty()]);
 assert.equal(b.request.items.length,1);
 assert.match(b.request.items[0].description,/March/);
 assert.deepEqual(plain(billingAmounts(b.billing)),{total:99950,due:99950,count:1});
});
test('editing older billing records normalizes no-service rows before document save',()=>{
 const input=[row('1','1500'),row('0','1500','load'),row('1','0.00'),row('','','load'),row('1','1500'),row('0','0','load','none')];
 const clean=normalizeBillingRows(input);
 for(const i of [1,2,3,5]){assert.equal(clean[i].qty,'');assert.equal(clean[i].rate,'');assert.equal(clean[i].ref,'')}
 assert.deepEqual(plain(billingAmounts({rows:clean,credits:'',adjustments:''})),{total:300000,due:300000,count:2});
});
test('all-zero quarter does not create an artificial purchase transaction',()=>{
 assert.throws(()=>draft([row('1','0'),empty(),row('0','0'),empty(),empty(),empty()]),/at least one billable service charge/);
});
test('negative or invalid charges still fail validation',()=>{
 for(const [qty,rate] of [['-1','1500'],['1','-1'],['1','1.001'],['1.5','20']])assert.throws(()=>billingCharge(row(qty,rate)));
});
test('dedicated billing form has optional quantity and rate fields accepting numeric zero',()=>{
 const qty=primary.match(/<input inputmode="numeric" name="qty[^>]+>/)?.[0],rate=primary.match(/<input name="rate[^>]+>/)?.[0];
 assert.ok(qty&&rate);
 for(const tag of [qty,rate]){assert.match(tag,/min="0"/);assert.doesNotMatch(tag,/\brequired\b/)}
 assert.match(primary,/₱0\.00 · No billing/);
 assert.match(primary,/rows:billingRowsForKind\(/);
});

const edit=primary.slice(primary.indexOf('function billingEditData('),primary.indexOf('function billingEdit(){'));
vm.runInContext(edit,c);
const editBill=vm.runInContext('billingEditData',c);
test('focused edit saves blank months and calculates credits/adjustments without changing the purchase',()=>{
 const original={id:'TEST-1',school,year:2026,totalCents:300000};
 const input={quarter:'1',number:'TEST-BILL-001',date:'2026-03-31',due:'2026-04-10',credits:'100',adjustments:'-50',rows:[row('1','1500'),empty(),row('0','1500'),empty(),row('1','1500'),empty()]};
 const b=editBill(input,original,[original]);
 assert.deepEqual(plain(billingAmounts(b)),{total:300000,due:285000,count:2});
 assert.equal(b.rows[2].qty,'');
 assert.equal(original.totalCents,300000);
 assert.throws(()=>editBill(input,original,[{id:'TEST-2',school,docs:{billing:{number:'test-bill-001'}}}]),/already saved/);
});
test('print only enables for a successfully loaded matching BILL preview',()=>{
 const code=primary.slice(primary.indexOf('function printBillingPreview(){'),primary.indexOf('async function showDoc(type){'));
 let printed=0;
 const btn={hidden:false,disabled:false},marker={content:'3'};
 const frame={dataset:{printLoad:'3'},contentDocument:{querySelector:()=>marker},contentWindow:{focus(){},print(){printed++}}};
 const v=vm.createContext({selectedDoc:'BILL',previewLoad:3,$:id=>id==='frame'?frame:btn,notice:()=>{}});
 vm.runInContext(code,v);
 const print=()=>vm.runInContext('printBillingPreview()',v);
 print();assert.equal(printed,1);
 btn.disabled=true;print();assert.equal(printed,1);
 btn.disabled=false;v.selectedDoc='DV';print();assert.equal(printed,1);
 v.selectedDoc='BILL';v.previewLoad=4;print();assert.equal(printed,1);
 v.previewLoad=3;marker.content='2';print();assert.equal(printed,1);
 assert.match(primary,/allow-same-origin allow-modals/);
 assert.match(primary,/default-src \\'none\\'/);
 assert.match(primary,/Print A4 \/ Save PDF/);
 assert.match(primary,/data-bill-preview/);
});
const {billingKind,billingStatementMarkup,billingRowsForKind,billingSavedNumber,billingRowAllowed}=vm.runInContext('({billingKind,billingStatementMarkup,billingRowsForKind,billingSavedNumber,billingRowAllowed})',c);
test('new Internet and Mobile Load records have mutually exclusive invoice items and statement purposes',()=>{
 const internet=draft([row('1','1500'),empty(),empty(),empty(),row('1','1500'),empty()]);
 const mobile=draft([empty(),row('3','100','load'),empty(),row('2','200','load'),empty(),empty()],'mobile');
 assert.match(internet.request.purpose,/^Internet services billing/);
 assert.match(mobile.request.purpose,/^Mobile load billing/);
 assert.equal(billingKind({...internet.request,docs:{billing:internet.billing}}),'internet');
 assert.equal(billingKind({...mobile.request,docs:{billing:mobile.billing}}),'mobile');
 assert.ok(internet.request.items.every(i=>i.description.startsWith('Internet Services')));
 assert.ok(mobile.request.items.every(i=>i.description.startsWith('Mobile Load')));
 assert.equal(billingAmounts(mobile.billing).due,70000);
 assert.equal(billingAmounts(internet.billing).due,300000);
 assert.throws(()=>draft([row('1','1500'),row('1','200','load'),empty(),empty(),empty(),empty()]),/separate billing statements/);
 assert.throws(()=>draft([row('1','1500'),row('1','200','load'),empty(),empty(),empty(),empty()],'mobile'),/separate billing statements/);
});
test('old mixed statements are retained separately and incomplete typed transactions are recognized',()=>{
 const mixed={purpose:'Internet / mobile load billing – Q1 2026 · TEST-MIX',docs:{billing:{rows:[row('1','1500'),row('1','250','load'),empty(),empty(),empty(),empty()]}}};
 const snapshot=JSON.stringify(mixed);
 assert.equal(billingKind(mixed),'legacy');
 assert.equal(billingKind({purpose:'Internet services billing – Q1 2026 · TEST-INT-001'}),'internet');
 assert.equal(billingKind({purpose:'Mobile load billing – Q1 2026 · TEST-LOAD-001'}),'mobile');
 assert.equal(billingSavedNumber({purpose:'Mobile load billing – Q1 2026 · TEST-LOAD-001'}),'TEST-LOAD-001');
 assert.equal(JSON.stringify(mixed),snapshot);
 assert.ok(billingRowAllowed('legacy',0)&&billingRowAllowed('legacy',1));
});
test('service-specific edit prevents adding a charge for the other service',()=>{
 const r={id:'TEST-1',school,year:2026,totalCents:150000,purpose:'Internet services billing – Q1 2026 · TEST-INT-001'};
 const input={quarter:'1',number:'TEST-INT-001',date:'2026-03-31',rows:[row('1','1500'),row('1','100','load'),empty(),empty(),empty(),empty()]};
 assert.throws(()=>editBill(input,r,[r]),/separate billing statements/);
 input.rows[1]=empty();
 assert.equal(billingAmounts(editBill(input,r,[r])).due,150000);
 assert.throws(()=>editBill(input,r,[{id:'TEST-2',school,purpose:'Mobile load billing – Q1 2026 · TEST-INT-001'}]),/already saved/);
});
test('A4 statement reuses the same template, style, and watermark and changes the subtitle only',()=>{
 const markup='<html><head><style>@page{size:A4;margin:16mm}</style></head><body><div class="center">Internet Services and/or Mobile Load</div><p>FOR XJC COMPUTER SERVICES USE ONLY</p></body></html>';
 for(const [kind,title] of [['internet','Internet Services'],['mobile','Mobile Load']]){
  const r={purpose:(kind==='internet'?'Internet services':'Mobile load')+' billing – Q1 2026 · TEST'};
  assert.equal(billingStatementMarkup(markup,r),markup.replace('Internet Services and/or Mobile Load',title));
 }
 assert.equal(billingStatementMarkup(markup,{purpose:'Internet / mobile load billing – Q1 2026 · TEST'}),markup);
});
test('new and edit forms render only three service-specific quantity and rate fields',()=>{
 const start=primary.indexOf('function billingNew(){'),end=primary.indexOf('function dashboard(){',start);
 vm.runInContext(primary.slice(start,end),c);
 const els=new Map();
 const el=id=>{if(!els.has(id))els.set(id,{textContent:'',value:'',elements:{namedItem:()=>({value:''})}});return els.get(id)};
 const f={name:'TEST SCHOOL',id:'999991'};
 Object.assign(c,{session:{role:'school',school:f},ownerMonitoringAllowed:()=>false,app:{innerHTML:''},$:el,nav:()=>'',bindNav:()=>{},E:x=>String(x??''),pesos:x=>String(x),safe:fn=>fn});
 for(const kind of ['internet','mobile']){
  c.billingService=kind;
  vm.runInContext('billingNew()',c);
  const main=c.app.innerHTML;
  const wanted=kind==='internet'?[0,2,4]:[1,3,5];
  assert.deepEqual([...main.matchAll(/name="qty(\d+)"/g)].map(m=>Number(m[1])),wanted);
  assert.deepEqual([...main.matchAll(/name="rate(\d+)"/g)].map(m=>Number(m[1])),wanted);
  c.current={id:'TEST',school:f,year:2026,totalCents:150000,purpose:(kind==='internet'?'Internet services':'Mobile load')+' billing – Q1 2026 · TEST'};
  vm.runInContext('billingEdit()',c);
  const edited=c.app.innerHTML;
  assert.deepEqual([...edited.matchAll(/name="qty(\d+)"/g)].map(m=>Number(m[1])),wanted);
  assert.deepEqual([...edited.matchAll(/name="rate(\d+)"/g)].map(m=>Number(m[1])),wanted);
 }
});
test('admin billing form selects registered school and submits exactly one atomic supplier billing call',async()=>{
 const start=primary.indexOf('function billingNew(){'),end=primary.indexOf('function dashboard(){',start);
 vm.runInContext(primary.slice(start,end),c);
 const schools=[{id:'999991',name:'TEST ALPHA',district:'A'},{id:'999992',name:'TEST BETA',district:'B'}];
 const values={schoolId:'999992',year:'2026',quarter:'1',fund:'MOOE',number:'TEST-OWNER-INT-001',date:'2026-03-31',due:'',account:'',remarks:'',qty0:'1',rate0:'1500',qty2:'0',rate2:'0',qty4:'1',rate4:'1500'};
 const fields=new Map(),els=new Map(),calls=[];
 const named=n=>{if(!fields.has(n))fields.set(n,{value:values[n]||'',checked:n==='testConfirm'});return fields.get(n)};
 const el=id=>{if(!els.has(id))els.set(id,{textContent:'',elements:{namedItem:named}});return els.get(id)};
 Object.assign(c,{session:{role:'admin'},data:{requests:[]},billingService:'internet',ownerMonitoringAllowed:()=>true,app:{innerHTML:'',querySelectorAll:()=>[]},$:el,nav:()=>'',bindNav:()=>{},E:x=>String(x??''),pesos:x=>String(x),safe:fn=>fn,confirm:()=>true,api:async(url,body)=>{calls.push({url,body:JSON.parse(JSON.stringify(body))});return {id:'TEST-ISSUED'}},refresh:async()=>{},notice:()=>{}});
 vm.runInContext('billingNewForm('+JSON.stringify(schools)+')',c);
 assert.match(c.app.innerHTML,/name="schoolId" required/);
 assert.match(c.app.innerHTML,/TEST ALPHA/);assert.match(c.app.innerHTML,/TEST BETA/);
 assert.deepEqual([...c.app.innerHTML.matchAll(/name="qty(\d+)"/g)].map(m=>Number(m[1])),[0,2,4]);
 await el('billForm').onsubmit();
 assert.equal(calls.length,1);
 assert.equal(calls[0].url,'/api/billing');
 assert.equal(calls[0].body.schoolId,'999992');
 assert.equal(calls[0].body.kind,'internet');
 assert.equal(calls[0].body.confirm,true);
 assert.equal(calls[0].body.billing.rows[2].qty,'');
 assert.equal(c.screen,'detail');
 assert.equal(c.selectedDoc,'BILL');
});
test('supplier billing creation/edit controls are role-gated and separate from purchase editing',()=>{
 assert.match(primary,/screen==='billingNew'&&\(session.role==='school'\|\|ownerMonitoringAllowed\(\)\)/);
 assert.match(primary,/api\('\/api\/accounts'\)\.then\(a=>/);
 assert.match(primary,/function canEditBill\(r\)\{return canEditDocuments\(r\)&&\(!r.billingPreparedBy\|\|ownerMonitoringAllowed\(\)\)/);
 assert.match(primary,/function canEditPurchase\(r\)\{return !!r&&r.billingPreparedBy!=='owner'/);
 assert.match(primary,/r.billingPreparedBy==='owner'&&!ownerMonitoringAllowed\(\)\?r.docs\?\.billing\|\|null/);
});
