import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const source=fs.readFileSync('index.html','utf8');
const declarations=source.slice(source.indexOf('let adminSession=null,adminVerified='),source.indexOf('let pendingProductImage='));
const headers=source.slice(source.indexOf('function authHeaders('),source.indexOf('async function parseResponse('));
const auth=source.slice(source.indexOf('const OWNER_PAGES='),source.indexOf('function mapPublicProduct('));
const show=source.slice(source.indexOf('async function show(id)'),source.indexOf('\nasync function saveProduct('));
const code=declarations+headers+auth+show+'\n;globalThis.test={show,adminLogin,adminLogout,initOwnerEntry,refreshAdminState,ensureAdminSession,checkOwnerAccess,authHeaders,session:()=>adminSession,verified:()=>adminVerified,setMode:v=>transportMode=v};';
const pageIds=['store','sellerListingPage','transportSubmitPage','transportAdminPage','cartPage','wishlistPage','checkoutPage','specialOrderPage','trackPage','posPage','eloadPage','internetPage','reportsPage','fuelPage','fuelAdminPage','admin','adminLoginPage','servicePage','inquiryPage','serviceAdmin','hwQuoteCustomer','hwQuoteAdmin','cashWithdrawalPage','gcashPage'];
const elements=new Map();
function element(id){let classes=new Set();if(pageIds.includes(id)&&id!=='store')classes.add('hidden');if(['ownerAdminNav','adminProtected','adminSessionPanel'].includes(id))classes.add('hidden');return {id,value:'',hidden:id==='ownerAdminNav',textContent:'',disabled:false,classList:{contains:c=>classes.has(c),toggle(c,v){if(v===undefined)v=!classes.has(c);v?classes.add(c):classes.delete(c);return v}},removeAttribute(){}}}
function get(id){if(!elements.has(id))elements.set(id,element(id));return elements.get(id)}
for(const id of pageIds)get(id);
const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
const local=storage(),session=storage(),SESSION_KEY='mas_online_admin_session_v1';
local.setItem(SESSION_KEY,JSON.stringify({access_token:'old-persistent-token'}));
let privateLoads=0,member='owner',online=true,requests=[],redirect='',alerts=[],holdMembership=null;
const activeNavigationPage=()=>pageIds.find(id=>!get(id).classList.contains('hidden'))||'store';
const location={href:'https://example.test/shop/',replace(url){redirect=url;this.href=url}};
const sandbox={SESSION_KEY,SB_KEY:'mock-key',SB_URL:'https://mock.invalid',Date,URL,location,localStorage:local,sessionStorage:session,
 document:{getElementById:get,querySelector:()=>get('inquiry-float'),querySelectorAll:()=>pageIds.map(get)},
 activeNavigationPage,transportMode:'partner',masAdminEmail:get('masAdminEmail'),masAdminPassword:get('masAdminPassword'),adminSessionPanel:get('adminSessionPanel'),adminProtected:get('adminProtected'),adminSessionText:get('adminSessionText'),
 closeCatalogDetail(){},window:{MAS_HW:{clearAdmin(){}}},MAS_CASH:{clearAdmin(){},fill(){}},MAS_GCASH:{clearAdmin(){},fill(){}},masAnnouncement:{fill(){}},masPromo:{resume(){}},navCanLeave:()=>true,navClearDraft(){},scrollTo(){},updateCart(){},renderWishlist(){},loadUnifiedFuelPrices(){},
 loadAdminData:async()=>{privateLoads++},loadFinance:async()=>{privateLoads++},loadPublicData:async()=>{},refreshPOS(){},loadEloadSales:async()=>{},loadInternetSales:async()=>{},renderReports:async()=>{},loadIntegratedFuelAdmin:async()=>{},
 parseResponse:async r=>{if(!r.ok)throw Error('unauthorized');return r.data},
 fetch:async(url,opt)=>{requests.push(url);if(!online)throw Error('offline');
    if(url.includes('grant_type=password'))return {ok:true,data:{access_token:'mock-'+member,refresh_token:'mock-refresh',user:{id:member},expires_in:3600}};
    if(url.includes('/mas_admins?')){if(holdMembership)await holdMembership;
      return {ok:true,data:member==='owner'?[{user_id:'owner',role:'admin'}]:member==='wrong-role'?[{user_id:'wrong-role',role:'staff'}]:member==='mismatch'?[{user_id:'other-account',role:'admin'}]:[]}}
    if(url.includes('/logout'))return {ok:true,data:null};throw Error('Unexpected fetch: '+url)
 },alert:m=>alerts.push(m),setInterval(){},console};
const ctx=vm.createContext(sandbox);vm.runInContext(code,ctx);
const api=ctx.test;
assert.equal(local.getItem(SESSION_KEY),null);assert.equal(get('ownerAdminNav').hidden,true);assert.equal(activeNavigationPage(),'store');
assert.equal(await api.show('admin'),false);assert.equal(activeNavigationPage(),'store');
for(const id of ['serviceAdmin','transportAdminPage','posPage','eloadPage','internetPage','reportsPage','fuelAdminPage','hwQuoteAdmin'])assert.equal(await api.show(id),false);
api.setMode('admin');assert.equal(await api.show('transportSubmitPage'),false);api.setMode('partner');assert.notEqual(await api.show('transportSubmitPage'),false);
assert.throws(()=>api.authHeaders(true),/Owner sign-in required/);
location.href='https://example.test/shop/?admin=1';await api.initOwnerEntry();assert.equal(activeNavigationPage(),'adminLoginPage');assert.equal(privateLoads,0);assert.equal(get('ownerAdminNav').hidden,true);
async function attempt(who){member=who;get('masAdminEmail').value='test@example.test';get('masAdminPassword').value='sample-only';await api.adminLogin()}
for(const who of ['customer','wrong-role','mismatch']){await attempt(who);assert.equal(activeNavigationPage(),'adminLoginPage');assert.equal(session.getItem(SESSION_KEY),null);assert.equal(api.verified(),false);assert.equal(get('ownerAdminNav').hidden,true)}
await attempt('owner');assert.equal(activeNavigationPage(),'admin');assert.equal(api.verified(),true);assert.equal(get('ownerAdminNav').hidden,false);assert.equal(get('adminProtected').classList.contains('hidden'),false);assert.ok(session.getItem(SESSION_KEY));assert.equal(local.getItem(SESSION_KEY),null);assert.equal(privateLoads,2);assert.equal(api.authHeaders(true).Authorization,'Bearer mock-owner');
await api.show('store');assert.equal(activeNavigationPage(),'store');const prior=privateLoads;await api.refreshAdminState(false);assert.equal(privateLoads,prior);
let release;holdMembership=new Promise(r=>{release=r});const pending=api.show('admin');await api.show('store');release();assert.equal(await pending,false);holdMembership=null;assert.equal(activeNavigationPage(),'store');
await api.show('admin');assert.equal(activeNavigationPage(),'admin');online=false;assert.equal(await api.ensureAdminSession(),false);assert.equal(api.session(),null);assert.equal(session.getItem(SESSION_KEY),null);assert.equal(get('ownerAdminNav').hidden,true);assert.equal(activeNavigationPage(),'store');assert.equal(redirect,'https://example.test/shop/');
online=true;location.href='https://example.test/shop/?admin=1';await api.initOwnerEntry();await attempt('owner');api.adminLogout(false);assert.equal(session.getItem(SESSION_KEY),null);assert.equal(activeNavigationPage(),'store');assert.ok(requests.some(x=>x.includes('/logout?scope=local')));
assert.match(source,/id='ownerAdminNav' class='hidden' hidden/);
assert.match(source,/id='adminLoginPage'/);assert.match(source,/isOwnerPage\(id\).*?ensureAdminSession\(\)/);
assert.match(fs.readFileSync('notification-preview/index.html','utf8'),/sessionStorage.getItem\('mas_online_admin_session_v1'\)/);
const sql=fs.readFileSync('owner-admin-access-hardening.sql','utf8');assert.match(sql,/mas_admins_single_owner/);assert.match(sql,/mas_cash_transactions_authenticated_update[^;]*mas_is_admin\(\)/);assert.match(sql,/mas_products_auth_read[^;]*mas_is_admin\(\)/);assert.match(sql,/revoke truncate, references, trigger/);
console.log('PASS: hidden public admin link, separate login, owner-only authorization for all protected routes, rejected non-owner/wrong-role/mismatched identity, per-tab session, stale navigation guard, fail-closed offline, logout, inbox session compatibility, SQL scope checks. Mock requests only.');
