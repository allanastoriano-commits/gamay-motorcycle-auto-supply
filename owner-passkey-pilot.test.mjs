import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
const source=fs.readFileSync('index.html','utf8');
const declarations=source.slice(source.indexOf('let adminSession=null,adminVerified='),source.indexOf('let pendingProductImage='));
const headers=source.slice(source.indexOf('function authHeaders('),source.indexOf('async function parseResponse('));
const auth=source.slice(source.indexOf('const OWNER_PAGES='),source.indexOf('function mapPublicProduct('));
const show=source.slice(source.indexOf('async function show(id)'),source.indexOf('\nasync function saveProduct('));
const code=declarations.replace("const OWNER_PASSKEY_PILOT_PROJECT_URL='';","const OWNER_PASSKEY_PILOT_PROJECT_URL='https://mock.invalid';")+headers+auth+show+'\n;globalThis.test={show,adminLogin,adminLogout,initOwnerEntry,refreshAdminState,ensureAdminSession,checkOwnerAccess,authHeaders,session:()=>adminSession,verified:()=>adminVerified,setMode:v=>transportMode=v,ownerPasskeyLogin,ownerPasskeyEnroll,ownerPasskeyAvailable,renderOwnerPasskeyControls,setSdkFactory:f=>ownerPasskeySDKPromise=Promise.resolve(f)};';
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
const sandbox={AbortController,navigator:{credentials:{get(){},create(){}}},SESSION_KEY,SB_KEY:'mock-key',SB_URL:'https://mock.invalid',Date,URL,location,localStorage:local,sessionStorage:session,
 document:{getElementById:get,querySelector:()=>get('inquiry-float'),querySelectorAll:()=>pageIds.map(get)},
 activeNavigationPage,transportMode:'partner',masAdminEmail:get('masAdminEmail'),masAdminPassword:get('masAdminPassword'),adminSessionPanel:get('adminSessionPanel'),adminProtected:get('adminProtected'),adminSessionText:get('adminSessionText'),
 closeCatalogDetail(){},window:{isSecureContext:true,PublicKeyCredential:function(){},MAS_HW:{clearAdmin(){}}},MAS_CASH:{clearAdmin(){},fill(){}},MAS_GCASH:{clearAdmin(){},fill(){}},masAnnouncement:{fill(){}},masPromo:{resume(){}},navCanLeave:()=>true,navClearDraft(){},scrollTo(){},updateCart(){},renderWishlist(){},loadUnifiedFuelPrices(){},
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
const bundled=fs.readFileSync('vendor/supabase-2.105.0.js');
assert.deepEqual(bundled,fs.readFileSync('node_modules/@supabase/supabase-js/dist/umd/supabase.js'));
const integrity='sha384-'+createHash('sha384').update(bundled).digest('base64');
assert.ok(source.includes(integrity));
assert.match(source,/const OWNER_PASSKEY_PILOT_PROJECT_URL='';/,'Unconfigured candidate must not activate passkey login.');
assert.match(source,/SB_URL===OWNER_PASSKEY_PILOT_PROJECT_URL/);
const official=createClient('https://mock.invalid','mock-key',{auth:{experimental:{passkey:true},persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
assert.equal(typeof official.auth.signInWithPasskey,'function');
assert.equal(typeof official.auth.registerPasskey,'function');

let calls=0,enrolls=0,sets=0,factoryCalls=0,error=null,hold=null,lastSignal=null,restoredUser='owner';
const mockSession=(id=member,token='mock-'+id)=>({access_token:token,refresh_token:'mock-refresh',user:{id},expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600});
api.setSdkFactory((url,key,opts)=>{
 factoryCalls++;
 assert.equal(url,'https://mock.invalid');
 assert.equal(opts.auth.experimental.passkey,true);
 assert.equal(opts.auth.persistSession,false);
 assert.equal(opts.auth.autoRefreshToken,false);
 assert.equal(opts.auth.detectSessionInUrl,false);
 return {auth:{
  async signInWithPasskey({options}){calls++;lastSignal=options.signal;if(hold)await hold;return error?{data:null,error}:{data:{session:mockSession()},error:null}},
  async setSession({access_token,refresh_token}){sets++;return {data:{session:{...mockSession(restoredUser,access_token),refresh_token},user:{id:restoredUser}},error:null}},
  async registerPasskey({options}){enrolls++;lastSignal=options.signal;return error?{data:null,error}:{data:{id:'sample-credential'},error:null}}
 }};
});
const login=()=>get('ownerLoginStatus').textContent;
const setup=()=>get('ownerPasskeySetupStatus').textContent;
const openLogin=async()=>{location.href='https://example.test/shop/?admin=1';await api.initOwnerEntry();assert.equal(activeNavigationPage(),'adminLoginPage')};
const password=async(who='owner')=>{member=who;get('masAdminEmail').value='test@example.test';get('masAdminPassword').value='sample-only';await api.adminLogin()};
const logout=()=>api.adminLogout(false);
assert.equal(api.ownerPasskeyAvailable(),false);await api.ownerPasskeyLogin();assert.equal(calls,0);
await openLogin();assert.equal(api.ownerPasskeyAvailable(),true);
assert.equal(get('ownerPasskeySignIn').hidden,false);
sandbox.window.isSecureContext=false;assert.equal(api.ownerPasskeyAvailable(),false);await api.ownerPasskeyLogin();assert.equal(calls,0);sandbox.window.isSecureContext=true;
error={code:'passkey_disabled'};await api.ownerPasskeyLogin();assert.match(login(),/not enabled/);assert.equal(activeNavigationPage(),'adminLoginPage');assert.equal(session.getItem(SESSION_KEY),null);assert.equal(get('ownerLoginButton').disabled,false);
error={name:'NotAllowedError'};await api.ownerPasskeyLogin();assert.match(login(),/cancelled/);assert.equal(api.verified(),false);error=null;
for(const who of ['customer','wrong-role','mismatch']){
 member=who;await api.ownerPasskeyLogin();
 assert.equal(activeNavigationPage(),'adminLoginPage');assert.equal(api.verified(),false);assert.equal(session.getItem(SESSION_KEY),null);
 assert.equal(get('ownerAdminNav').hidden,true);assert.match(login(),/Sign-in denied/);
}
member='owner';await api.ownerPasskeyLogin();assert.equal(activeNavigationPage(),'admin');assert.equal(api.verified(),true);assert.equal(api.authHeaders(true).Authorization,'Bearer mock-owner');
assert.ok(session.getItem(SESSION_KEY));assert.equal(local.getItem(SESSION_KEY),null);
await api.ownerPasskeyEnroll();assert.match(setup(),/sign in with your existing password/);assert.equal(enrolls,0);
logout();await openLogin();await password();assert.equal(activeNavigationPage(),'admin');assert.equal(get('masAdminPassword').value,'');assert.equal(get('ownerPasskeySettings').hidden,false);
await Promise.all([api.ownerPasskeyEnroll(),api.ownerPasskeyEnroll()]);
assert.equal(sets,1);assert.equal(enrolls,1);assert.match(setup(),/Passkey registered/);assert.equal(local.getItem(SESSION_KEY),null);
restoredUser='other-account';await api.ownerPasskeyEnroll();assert.equal(sets,2);assert.equal(enrolls,1);assert.match(setup(),/could not be verified/);restoredUser='owner';
logout();await openLogin();let release;hold=new Promise(resolve=>{release=resolve});member='owner';
const pending=api.ownerPasskeyLogin();await new Promise(r=>setTimeout(r,0));assert.ok(lastSignal&&!lastSignal.aborted);
await api.show('store');release();await pending;hold=null;
assert.equal(activeNavigationPage(),'store');assert.equal(session.getItem(SESSION_KEY),null);assert.equal(api.verified(),false);assert.ok(requests.some(url=>url.includes('logout?scope=local')));
await openLogin();await password();assert.equal(activeNavigationPage(),'admin');logout();assert.equal(session.getItem(SESSION_KEY),null);assert.equal(local.getItem(SESSION_KEY),null);
assert.ok(factoryCalls>=7);
console.log('PASS: pinned self-hosted official SDK/integrity, locked pilot configuration, owner entry only, insecure-context denial, disabled/cancelled passkey fallback, role/mismatched-owner denial, approved owner sign-in, password fallback, fresh-password-only enrollment, duplicate-click and session mismatch checks, late-result rejection, no new persistent auth storage, logout. Simulated auth and WebAuthn; no live requests.');
