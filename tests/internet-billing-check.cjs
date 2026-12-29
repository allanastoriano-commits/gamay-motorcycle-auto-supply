const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=process.env.GSS_TEST_ROOT||path.resolve(__dirname,'..');
const primary=fs.readFileSync(path.join(root,'school-procurement.html'),'utf8');
const pilot=fs.readFileSync(path.join(root,'school-procurement-billing-pilot.html'),'utf8');
test('regular and original billing-pilot URLs use identical synchronized source',()=>{
 assert.equal(primary,pilot);
 assert.match(primary,/v1\.3\.3/);
 assert.match(primary,/id="monitorNav"/);
 assert.match(primary,/id="billingNav"/);
 assert.match(primary,/Internet services &amp; mobile load · Billing Statement/);
 assert.doesNotThrow(()=>new vm.Script(primary.match(/<script>([\s\S]*?)<\/script>/)[1]));
});
const body=primary.slice(primary.indexOf('const BILL_PREFIX='),primary.indexOf('function billingNew()'));
const c=vm.createContext({});vm.runInContext("const isFuel=r=>r?.supplierId==='mcloi';"+body,c);
const {billingCharge,normalizeBillingRows,billingAmounts,billingDraft}=vm.runInContext('({billingCharge,normalizeBillingRows,billingAmounts,billingDraft})',c);
const plain=v=>JSON.parse(JSON.stringify(v));
const row=(qty,rate,unit='month',ref='')=>({qty,rate,unit,ref});
const empty=()=>row('','','month');
const school={id:'999991'};
const draft=rows=>billingDraft({year:2026,quarter:'1',number:'TEST-BILL-001',date:'2026-03-31',fund:'MOOE',rows},school,[]);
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
 assert.match(primary,/rows:normalizeBillingRows|rows:normalizeBillingRows\(/);
});
