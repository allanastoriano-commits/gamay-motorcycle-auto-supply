const fs=require('node:fs'), vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const root=process.env.NAV_ROOT||path.resolve(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),hw=fs.readFileSync(path.join(root,'hardware-quotations.js'),'utf8'),sw=fs.readFileSync(path.join(root,'service-worker.js'),'utf8');
for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new vm.Script(m[1]); new vm.Script(hw);new vm.Script(sw);
const ids=['headerHome','footerHome','categoryBack','sellerListingPage','sellerCategory','sellerSubmitButton','sellerSubmitForm','transportSubmitPage','hwQuoteCustomer'];
for(const id of ids)assert.equal([...html.matchAll(new RegExp('id=[\'"]'+id+'[\'"]','g'))].length,1,id);
for(const id of ['headerHome','footerHome','categoryBack'])assert(html.match(new RegExp('id=[\'"]'+id+'[\'"][^>]*onclick=[\'"]goHome\\(\\)')));
assert(html.includes("sellerCategory.innerHTML='<option value=\"\" disabled selected>Choose a product category</option>'"));
assert(html.includes("openTransportForm('partner',null,'seller')"));assert(html.includes("else if(transportReturnToSeller)show('sellerListingPage')"));
assert(html.includes("navClearDraft('sellerListingPage');b.disabled=false"));assert(html.includes("tableWrite('mas_partner_listings','POST',payload,false,'return=minimal')"));
assert(html.includes("tableWrite('mas_transport_listings','POST',payload,false,'return=minimal')"));
assert(hw.includes("window.navClearDraft?.('hwQuoteCustomer')"));assert(hw.includes('canLeaveAdmin,requestBusy:'));
assert(sw.includes('v1.2.3-buy-now'));assert(sw.includes('hardware-quotations.css?v=1.2.1'));
const block=html.slice(html.indexOf('const navDraftPages=new Set();'),html.indexOf('function findCompatible()'));
let page='store',confirmResponse=true,confirmCount=0,rendered=null,scrollCount=0,alertCount=0,openTransportArgs=null,adminAllow=true,requestBusy=false;
const inputs=Object.fromEntries(['search','marketKeyword','make','model','year','transportRouteFilter','transportTypeFilter','vehicle','sellerSubmitButton'].map(k=>[k,{value:'old filter',selectedIndex:2,disabled:false}]));
const ctx={document:{querySelectorAll:()=>[{id:page,classList:{contains:()=>false}}],getElementById:id=>inputs[id],addEventListener(){}},window:{ MAS_HW:{canLeaveAdmin:()=>adminAllow,requestBusy:()=>requestBusy},scrollTo:()=>scrollCount++},confirm:()=>{confirmCount++;return confirmResponse},alert:()=>alertCount++,show:id=>{page=id},renderProducts:f=>{rendered=f},marketCompatibility:true,transportBusy:false,checkoutBusy:false,openTransportForm:(...args)=>{openTransportArgs=args}};
vm.createContext(ctx);vm.runInContext(block,ctx);
const run=(v)=>vm.runInContext(v,ctx);
function inputIn(id){ctx.event={target:{matches:()=>true,closest:()=>({id})}};run('recordNavDraft(event)')}
for(const view of ['sellerListingPage','transportSubmitPage','cartPage','wishlistPage','checkoutPage','specialOrderPage','trackPage','fuelPage','servicePage','inquiryPage','admin','hwQuoteCustomer','hwQuoteAdmin']){
 page=view;rendered='__school__';inputs.search.value='paper';inputs.marketKeyword.value='paper';ctx.marketCompatibility=true;
 assert.equal(run('goHome()'),true);assert.equal(page,'store');assert.equal(rendered,'');assert.equal(inputs.search.value,'');assert.equal(inputs.marketKeyword.value,'');assert.equal(ctx.marketCompatibility,false)
}
assert.equal(scrollCount,13);
page='sellerListingPage';inputIn(page);confirmResponse=false;assert.equal(run('goHome()'),false);assert.equal(page,'sellerListingPage');
assert.equal(run('openSellerTransport()'),undefined);assert.equal(openTransportArgs,null);confirmResponse=true;run('openSellerTransport()');assert.deepEqual(openTransportArgs,['partner',null,'seller']);
assert.equal(run('goHome()'),true);assert.equal(page,'store');
page='hwQuoteCustomer';inputIn(page);requestBusy=true;assert.equal(run('goHome()'),false);assert.equal(page,'hwQuoteCustomer');requestBusy=false;confirmResponse=false;assert.equal(run('goHome()'),false);confirmResponse=true;assert.equal(run('goHome()'),true);
page='transportSubmitPage';ctx.transportBusy=true;assert.equal(run('goHome()'),false);ctx.transportBusy=false;
page='hwQuoteAdmin';adminAllow=false;assert.equal(run('goHome()'),false);adminAllow=true;assert.equal(run('goHome()'),true);
page='sellerListingPage';inputs.sellerSubmitButton.disabled=true;assert.equal(run('goHome()'),false);inputs.sellerSubmitButton.disabled=false;
console.log('PASS: syntax; 13 Home transitions; filter clearing; draft cancellation; in-progress request guards; seller and transport return wiring; approval POST paths; PWA cache revision.');
