/* Node-only isolation harness: browser DOM/media and network are mocked.
 * Usage: node test-video-promotion.js path/to/candidate/index.html
 */
const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const html=fs.readFileSync(process.argv[2]||'index.html','utf8');
const start=html.indexOf('function setupMasAnnouncement(){'),end=html.indexOf('const masAnnouncement=setupMasAnnouncement();',start);
const code=html.slice(start,end)+'\n globalThis.announcement=setupMasAnnouncement();';
const ids=[...new Set(Array.from(html.matchAll(/id="(masAnnouncement[^"]+)"/g),m=>m[1]))];
let probeDuration=6, allowAdmin=true, legacy=false, saved, calls=[], activeObserver, failSign=false;
const path='clips/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.mp4';
const poster='data:image/png;base64,AAAA';
const date=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
const initial={id:1,enabled:true,title:'Christmas promo',message:'Sample only',display_from:date,display_through:date,image_data:poster,video_path:''};
saved={...initial};
class E{
  constructor(){this.classes=new Set(['hidden']);this.classList={add:x=>this.classes.add(x),remove:x=>this.classes.delete(x),contains:x=>this.classes.has(x),toggle:(x,b)=>b?this.classes.add(x):this.classes.delete(x)};this.attr={};this.value='';this.disabled=false;this.textContent='';this.events={};this.paused=true;this.ended=false;this.readyState=0}
  addEventListener(n,f){this.events[n]=f}
  async fire(n,extra={}){return this.events[n]?.({target:this,...extra})}
  getAttribute(n){return this.attr[n]||null}
  removeAttribute(n){delete this.attr[n]}
  set src(v){this.attr.src=v;if(this.onloadedmetadata){this.duration=probeDuration;this.videoWidth=320;this.videoHeight=180;queueMicrotask(()=>this.onloadedmetadata())}}
  get src(){return this.attr.src}
  load(){}
  pause(){this.paused=true}
  async play(){this.paused=false;this.readyState=4;await this.fire('playing')}
}
const els=Object.fromEntries(ids.map(id=>[id,new E()]));
const doc={hidden:false,events:{},addEventListener(n,f){this.events[n]=f},getElementById(id){assert.ok(els[id],id);return els[id]},createElement(){return new E()}};
const globals={
 document:doc,navigator:{connection:{saveData:false}},matchMedia:()=>({matches:false}),
 window:{IntersectionObserver:true},IntersectionObserver:class{constructor(cb){activeObserver=cb}observe(){}},
 Date,Math,String,Array,Object,Number,RegExp,Error,Uint8Array,Promise,crypto:{randomUUID:()=>path.slice(6,-4)}, console,
 URL:class extends URL{static createObjectURL(){return 'blob:sample'}static revokeObjectURL(){}},
 setTimeout,clearTimeout,setInterval:()=>0,
 SB_URL:'https://example.test',
 authHeaders:(admin,extra)=>({admin,...extra}),
 ensureAdminSession:async()=>allowAdmin,
 tableGet:async(p,admin)=>{calls.push(['GET',p,admin]);if(admin&&!allowAdmin)throw Error('denied');if(legacy&&p.includes('video_path'))throw Error('column absent');if(!admin&&!saved.enabled)return [];let row={...saved};if(legacy)delete row.video_path;return [row]},
 tableWrite:async(p,m,payload,admin)=>{calls.push(['PATCH',payload,admin]);assert.equal(admin,true);Object.assign(saved,payload);return [{...saved}]},
 fetch:async(url,o)=>{calls.push([o.method,url,o.headers,o.body]);if(url.includes('/object/sign/')){if(failSign)throw Error('mock signing failure');return {signedURL:'/object/sign/mas-announcement-videos/'+path+'?token=test'}}if(o.method==='DELETE')return [{name:path}];return {Key:path}},
 parseResponse:async x=>x
};
vm.createContext(globals);vm.runInContext(code,globals);
const A=globals.announcement,el=x=>els['masAnnouncement'+x],wait=()=>new Promise(resolve=>setTimeout(resolve,10));
const assertText=(id,re)=>assert.match(el(id).textContent,re);
function file({type='video/mp4',size=5000,signature=true}={}){return {type,size,slice:()=>({arrayBuffer:async()=>new Uint8Array([0,0,0,16,...(signature?[102,116,121,112]:[1,2,3,4]),0,0,0,0]).buffer})}}
async function choose(f){el('VideoFile').files=[f];await el('VideoFile').fire('change');await wait()}
async function main(){
 await wait();
 assert.equal(el('Banner').classList.contains('hidden'),false);
 assert.equal(el('Image').src,poster);
 assert.equal(el('VideoWrap').classList.contains('hidden'),true);
 assert.equal(calls.filter(c=>c[0]==='POST').length,0);
 console.log('PASS poster-only announcement preserved');
 await A.fill();
 assert.equal(el('VideoFile').disabled,false);
 await choose(file({type:'video/webm'}));assertText('VideoEditStatus',/Choose an MP4/);
 await choose(file({size:5000001}));assertText('VideoEditStatus',/up to 5 MB/);
 await choose(file({signature:false}));assertText('VideoEditStatus',/Invalid MP4/);
 probeDuration=2;await choose(file());assertText('VideoEditStatus',/5.15 seconds/);
 probeDuration=16;await choose(file());assertText('VideoEditStatus',/5.15 seconds/);
 probeDuration=6;await choose(file());assertText('VideoEditStatus',/Video ready/);
 assert.equal(calls.filter(c=>c[0]==='POST').length,0);
 console.log('PASS valid file selected, incorrect type, size, container and duration rejected; no upload at selection');
 await el('Draft').fire('click');await wait();
 assert.equal(saved.enabled,false);assert.equal(saved.video_path,path);assert.equal(el('Banner').classList.contains('hidden'),true);
 assert.ok(calls.some(c=>c[0]==='POST'&&c[1].includes('/object/mas-announcement-videos/')&&c[2].admin));
 console.log('PASS draft uploads only on save, retains poster and remains hidden');
 await el('Publish').fire('click');await wait();
 assert.equal(saved.enabled,true);assert.equal(el('VideoWrap').classList.contains('hidden'),false);
 const publicSigns=()=>calls.filter(c=>c[0]==='POST'&&c[1].includes('/object/sign/')&&!c[2].admin).length;
 assert.equal(publicSigns(),0);
 activeObserver([{isIntersecting:true}]);await wait();
 assert.equal(publicSigns(),1);assert.equal(el('Video').muted,true);assert.equal(el('Video').paused,false);
 activeObserver([{isIntersecting:false}]);assert.equal(el('Video').paused,true);
 activeObserver([{isIntersecting:true}]);await wait();assert.equal(publicSigns(),1);
 console.log('PASS published video signs only when on-screen, begins muted, pauses off-screen and reuses URL');
 await el('Hide').fire('click');await wait();assert.equal(saved.enabled,false);assert.equal(el('Video').getAttribute('src'),null);assert.equal(saved.video_path,path);
 console.log('PASS hide stops video and keeps draft reference');
 await el('ClearVideo').fire('click');await el('Publish').fire('click');await wait();
 assert.equal(saved.video_path,'');assert.ok(calls.some(c=>c[0]==='DELETE'));assert.equal(el('Image').src,poster);
 console.log('PASS remove video retains poster and requests unused object cleanup');
 saved={...initial,video_path:path};await A.read();await wait();
 saved.display_through='2000-01-01';A.render();await A.read();await wait();assert.equal(el('Banner').classList.contains('hidden'),true);assert.equal(el('Video').getAttribute('src'),null);
 console.log('PASS expired promotion hides and clears video source');
 saved={...initial,video_path:path};globals.navigator.connection.saveData=true;activeObserver([{isIntersecting:false}]);await A.read();await wait();let before=publicSigns();activeObserver([{isIntersecting:true}]);await wait();assert.equal(publicSigns(),before);
 failSign=true;await el('Watch').fire('click');await wait();assertText('VideoStatus',/Video unavailable/);assert.equal(el('Image').src,poster);
 failSign=false;await el('Watch').fire('click');await wait();assert.equal(el('Video').paused,false);
 console.log('PASS data saver suppresses autoplay; signing failure leaves poster and manual retry works');
 legacy=true;saved={...initial};await A.read();await A.fill();await wait();assert.equal(el('VideoFile').disabled,true);assert.equal(el('Image').src,poster);
 await el('Publish').fire('click');await wait();assert.ok(!Object.hasOwn(calls.filter(c=>c[0]==='PATCH').at(-1)[1],'video_path'));
 console.log('PASS backward compatibility if video database column not installed');
 allowAdmin=false;await A.fill();assertText('Status',/Authorized admin/);assert.equal(el('Fields').disabled,true);
 console.log('PASS client refuses unauthenticated admin; server RLS remains to be tested');
}
main().catch(e=>{console.error(e);process.exitCode=1})
