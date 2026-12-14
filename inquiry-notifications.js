/* Isolated TEST module. No changes to inventory, sales, banner or order code. */
window.masNotify=(()=>{
 const el=id=>document.getElementById(id);
 const status=t=>el('masNotifyStatus').textContent=t;
 const endpoint=SB_URL+'/functions/v1/mas-inquiry-notify-test';
 const deviceKey='mas_notify_test_device';
 async function call(action,data={},admin=false){
   if(admin&&!await ensureAdminSession())throw Error('Admin login required.');
   const headers={'Content-Type':'application/json',apikey:SB_KEY};
   if(admin)headers.Authorization='Bearer '+adminSession.access_token;
   const response=await fetch(endpoint,{method:'POST',headers,body:JSON.stringify({action,...data}),signal:AbortSignal.timeout(15000)});
   return parseResponse(response);
 }
 function keyBytes(key){return Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(key.length/4)*4,'=')),c=>c.charCodeAt(0))}
 async function send(message){
   const node=el('masNotifyCustomerStatus');
   try{node.textContent='Sending inquiry to store…';await call('send',{message:message.slice(0,1000)});node.textContent='Inquiry sent to the store.'}
   catch(e){node.textContent='Automatic answer is available above, but delivery to the store was not confirmed.'}
 }
 async function enable(){
   try{
     if(!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window))throw Error('Use Chrome or the installed app on your Android phone.');
     if(await Notification.requestPermission()!=='granted')throw Error('Notification permission not granted.');
     status('Connecting alerts…');
     const {publicKey}=await call('key',{},true);
     const reg=await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('App worker not ready. Reopen app.')),10000))]);
     let sub=await reg.pushManager.getSubscription();
     if(sub&&sub.options.applicationServerKey&&String(new Uint8Array(sub.options.applicationServerKey))!==String(keyBytes(publicKey)))throw Error('Existing subscription uses a different key. Disable alerts first.');
     if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:keyBytes(publicKey)});
     await call('subscribe',{subscription:sub.toJSON()},true);
     localStorage.setItem(deviceKey,sub.endpoint);
     status('Phone alerts registered. Send a test inquiry to verify delivery.');
   }catch(e){status(e.message)}
 }
 async function disable(){
   try{
     const reg=await navigator.serviceWorker.getRegistration();
     const sub=await reg?.pushManager.getSubscription();
     const endpoint=sub?.endpoint||localStorage.getItem(deviceKey);
     if(endpoint)await call('unsubscribe',{endpoint},true);
     if(sub)await sub.unsubscribe();
     localStorage.removeItem(deviceKey);status('Alerts disabled on this phone.');
   }catch(e){status(e.message)}
 }
 async function inbox(){
   const list=el('masNotifyInbox');list.replaceChildren();
   try{const {messages}=await call('inbox',{},true);
     for(const item of messages){const p=document.createElement('p');p.className='panel';p.textContent=new Date(item.created_at).toLocaleString('en-PH')+' — '+item.message;list.append(p)}
     if(!messages.length)list.textContent='No inquiries yet.';status(messages.length+' recent inquiries.');
   }catch(e){status(e.message)}
 }
 window.addEventListener('load',()=>{if(new URLSearchParams(location.search).has('inquiry-alert')){void show('admin').then(()=>{if(adminSession)void inbox()})}});
 return {send,enable,disable,inbox};
})();