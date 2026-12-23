// Actual local Supabase REST/Auth/Storage integration test; test users only.
// Run ONLY against localhost; does not accept a hosted URL or production credentials.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
const API=process.env.API_URL;
assert.match(API??'',/^http:\/\/(127\.0\.0\.1|localhost):54321\/?$/,'Not the isolated default local Supabase endpoint');
const anon=process.env.PUBLISHABLE_KEY||process.env.ANON_KEY;
const service=process.env.SERVICE_ROLE_KEY;
assert.ok(anon&&service,'Missing ephemeral local keys');
const mp4=Buffer.from(readFileSync(new URL('./sample.mp4.b64',import.meta.url),'utf8'),'base64');
const bucket='mas-announcement-videos', clip='clips/'+randomUUID()+'.mp4', other='clips/'+randomUUID()+'.mp4';
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const endpoint='/rest/v1/mas_announcement_settings?id=eq.1';
const base='/storage/v1/object/';
function hdr(auth,extra={}){return {apikey:anon,...(auth?{Authorization:'Bearer '+auth}:{}),...extra}}
async function req(path,{method='GET',headers={},body}={}){
 const r=await fetch(API+path,{method,headers,body});
 const txt=await r.text();let data;try{data=JSON.parse(txt)}catch{data=txt}
 return {status:r.status,ok:r.ok,data};
}
async function expectOK(r,msg){const x=await r;assert.ok(x.ok,msg+' HTTP '+x.status+' '+JSON.stringify(x.data).slice(0,250));return x.data}
async function makeUser(prefix){
 const email=prefix+'-'+randomUUID()+'@example.com',password='LocalPilot-'+randomUUID();
 const user=await expectOK(req('/auth/v1/admin/users',{method:'POST',headers:{apikey:service,Authorization:'Bearer '+service,'Content-Type':'application/json'},body:JSON.stringify({email,password,email_confirm:true})}),'Create synthetic user');
 const token=await expectOK(req('/auth/v1/token?grant_type=password',{method:'POST',headers:hdr(null,{'Content-Type':'application/json'}),body:JSON.stringify({email,password})}),'Sign in synthetic user');
 return {id:user.id,token:token.access_token};
}
const admin=await makeUser('pilot-admin'),customer=await makeUser('pilot-customer');
assert.match(admin.id,/^[\da-f-]{36}$/i);
const psql=spawnSync('docker',['exec','-i','supabase_db_mas-video-pilot','psql','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'],{input:"insert into public.mas_admins(user_id) values ('"+admin.id+"');",encoding:'utf8'});
assert.equal(psql.status,0,psql.stderr);
const patch=(data,token)=>req(endpoint,{method:'PATCH',headers:hdr(token,{'Content-Type':'application/json','Prefer':'return=representation'}),body:JSON.stringify(data)});
const getRow=token=>req(endpoint+'&select=*',{headers:hdr(token)});
const upload=(p,token,file=mp4,mime='video/mp4')=>req(base+bucket+'/'+p,{method:'POST',headers:hdr(token,{'Content-Type':mime,'x-upsert':'false','Cache-Control':'max-age=0'}),body:file});
const sign=(p,token)=>req(base+'sign/'+bucket+'/'+p,{method:'POST',headers:hdr(token,{'Content-Type':'application/json'}),body:JSON.stringify({expiresIn:600})});
const del=(p,token)=>req(base+bucket,{method:'DELETE',headers:hdr(token,{'Content-Type':'application/json'}),body:JSON.stringify({prefixes:[p]})});
const saved=async()=>{const rows=await expectOK(getRow(admin.token),'Admin announcement read');assert.equal(rows.length,1);return rows[0]};
function checkDenied(r,msg){assert.ok(!r.ok||Array.isArray(r.data)&&r.data.length===0,msg+' unexpectedly allowed: HTTP '+r.status)}
const log=msg=>console.log('PASS — '+msg);
assert.equal((await expectOK(getRow(null),'Old public read'))[0].video_path,'');
checkDenied(await patch({title:'unauthorized'},null),'Anonymous write');
checkDenied(await patch({title:'unauthorized'},customer.token),'Non-admin write');
assert.equal((await saved()).title,'Synthetic test title');log('Existing announcement read and admin write authorization preserved');
checkDenied(await upload(other,null),'Anonymous upload');checkDenied(await upload(other,customer.token),'Non-admin upload');
log('Anonymous and non-admin uploads denied');
checkDenied(await upload(other,admin.token,Buffer.from('text'),'text/plain'),'Unsupported MIME upload');
checkDenied(await upload(other,admin.token,Buffer.alloc(5000001),'video/mp4'),'Oversized upload');
log('Storage MIME and 5 MB limits enforced');
await expectOK(upload(clip,admin.token),'Admin MP4 upload');
checkDenied(await upload(clip,admin.token),'Duplicate upload');
log('Admin MP4 accepted; overwrite denied');
await expectOK(patch({enabled:false,video_path:clip},admin.token),'Save draft');
await expectOK(sign(clip,admin.token),'Admin sign draft');
checkDenied(await sign(clip,null),'Anonymous draft sign');
checkDenied(await sign(clip,customer.token),'Non-admin draft sign');
assert.equal((await expectOK(getRow(null),'Public hidden settings')).length,0);
log('Private draft accessible only to admin');
await expectOK(patch({enabled:true,display_from:today,display_through:today},admin.token),'Publish active');
assert.equal((await expectOK(getRow(null),'Public active settings'))[0].video_path,clip);
const signed=await expectOK(sign(clip,null),'Anonymous active sign');
await expectOK(sign(clip,customer.token),'Customer active sign');
const u=new URL(signed.signedURL||signed.signedUrl||'',API+'/storage/v1/'), normalized=u.pathname.startsWith('/object/sign/')?new URL('/storage/v1'+u.pathname+u.search,API):u;
assert.equal(normalized.origin,new URL(API).origin);assert.equal(normalized.pathname,'/storage/v1/object/sign/'+bucket+'/'+clip);assert.ok(normalized.searchParams.has('token'));
const download=await fetch(normalized.href);assert.ok(download.ok,'Signed video GET '+download.status);assert.deepEqual(Buffer.from(await download.arrayBuffer()),mp4);
const range=await fetch(normalized.href,{headers:{Range:'bytes=0-15'}});assert.equal(range.status,206,'Video byte-range support');assert.deepEqual(Buffer.from(await range.arrayBuffer()),mp4.subarray(0,16));
log('Published clip signs anonymously, download matches source and byte-range playback works');
await expectOK(patch({enabled:false},admin.token),'Hide');
checkDenied(await sign(clip,null),'Hidden clip sign');
await expectOK(patch({enabled:true,display_from:'2000-01-01',display_through:'2000-01-02'},admin.token),'Expire');
checkDenied(await sign(clip,null),'Expired clip sign');
await expectOK(patch({enabled:true,display_from:'2099-01-01',display_through:'2099-01-02'},admin.token),'Schedule');
checkDenied(await sign(clip,null),'Future scheduled clip sign');
log('Hidden, expired and future clip cannot obtain new public signed URL');
await del(clip,admin.token);await expectOK(sign(clip,admin.token),'Current reference protected from delete');
await expectOK(patch({video_path:'',enabled:false},admin.token),'Clear reference');
checkDenied(await del(clip,customer.token),'Non-admin cleanup');
const deleted=await expectOK(del(clip,admin.token),'Cleanup');
assert.equal(deleted.length,1,'Cleanup should delete exactly one unused clip');
checkDenied(await sign(clip,admin.token),'Deleted clip sign');
log('Current clip protected against deletion; unused clip cleaned by admin only');
console.log('8 integration groups PASSED against disposable local Supabase.');
