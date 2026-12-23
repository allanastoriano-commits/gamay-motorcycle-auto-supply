(function(){
 'use strict';
 const $=id=>document.getElementById(id),list=$('masPrivateList'),history=$('masPrivateAdminHistory'),panel=$('masPrivateSection'),threadPanel=$('masPrivateThread'),reply=$('masPrivateReply'),send=$('masPrivateReplySend'),older=$('masPrivateThreadOlder'),more=$('masPrivateListOlder');
 let selected=null,cursor=null,threadCursor=null,busyReply=false,pending=null,listEpoch=0,threadEpoch=0,seen=new Set();
 const msg=s=>$('masPrivateAdminStatus').textContent=s;
 const accessible=()=>session&&!$('actions').hidden;
 async function api(action,data={}){if(!session)throw Error('Sign in first.');return json(BASE+'/functions/v1/mas-private-messaging',{action,...data},session.access_token)}
 function reset(){
  selected=null;cursor=null;threadCursor=null;pending=null;seen.clear();listEpoch++;threadEpoch++;list.replaceChildren();history.replaceChildren();reply.value='';threadPanel.hidden=true;panel.hidden=true;more.hidden=true;older.hidden=true;msg('');
 }
 function error(e){if(e.status===401||e.status===403){showLogin('Sign in with your authorized store admin account.');reset()}else msg(e.message||'Unable to load private conversations.')}
 function makeRow(c){
  const b=document.createElement('button');b.type='button';b.className='secondary mas-private-thread-link';b.dataset.conversation=c.id;
  const name=document.createElement('strong');name.textContent=c.customer_name+(c.last_customer_message_id>c.admin_read_through?' • NEW':'');
  const ref=document.createElement('small');ref.textContent='Conversation '+c.id.slice(0,8)+' · '+formatDate(c.last_activity);
  const last=document.createElement('span');last.textContent=(c.last_direction==='admin'?'You: ':'')+c.last_message;b.append(name,ref,last);
  b.onclick=()=>{if(busyReply)return;if(selected!==c.id&&reply.value.trim()&&!confirm('Discard the unsent reply?'))return;selected=c.id;pending=null;reply.value='';threadCursor=null;seen.clear();history.replaceChildren();threadPanel.hidden=false;void loadThread(false,true)};
  return b;
 }
 async function loadList(append=false){
  if(!accessible())return;if(append&&!cursor)return;
  const epoch=++listEpoch;more.disabled=true;
  try{
   const data=await api('admin_list',append?{before:cursor}:{});
   if(epoch!==listEpoch||!accessible())return;
   panel.hidden=false;if(!append)list.replaceChildren();
   list.querySelector('.mas-private-empty')?.remove();
   for(const c of data.conversations){if(!Array.from(list.children).some(e=>e.dataset.conversation===c.id))list.append(makeRow(c))}
   if(!list.children.length){const p=document.createElement('p');p.className='mas-private-empty';p.textContent='No private customer messages yet.';list.append(p)}
   cursor=data.nextCursor;more.hidden=!cursor;
  }catch(e){if(epoch===listEpoch)error(e)}finally{more.disabled=false}
 }
 function render(rows,append){
  if(!append){history.replaceChildren();seen.clear()}
  let frag=document.createDocumentFragment();
  for(const m of [...rows].reverse()){if(seen.has(m.id))continue;seen.add(m.id);const box=document.createElement('article');box.className='mas-admin-message '+(m.direction==='admin'?'from-admin':'from-customer');const meta=document.createElement('small');meta.textContent=(m.direction==='admin'?'Store administrator':'Customer')+' · '+formatDate(m.created_at);const p=document.createElement('p');p.textContent=m.message;box.append(meta,p);frag.append(box)}
  append?history.prepend(frag):history.append(frag);
 }
 async function loadThread(append=false,mark=false){
  if(!accessible()||!selected||(append&&!threadCursor))return;
  const id=selected,epoch=++threadEpoch;older.disabled=true;
  try{
   const data=await api('admin_thread',{conversation:id,...(append?{before:threadCursor}:{})});
   if(epoch!==threadEpoch||selected!==id||!accessible())return;
   $('masPrivateThreadName').textContent=data.conversation.customer_name+' • '+id.slice(0,8);
   const previousHeight=history.scrollHeight,oldTop=history.scrollTop;
   if(append){render(data.messages,true);threadCursor=data.nextCursor;history.scrollTop=history.scrollHeight-previousHeight+oldTop}
   else if(!seen.size||data.messages.some(m=>!seen.has(m.id))){render(data.messages,false);threadCursor=data.nextCursor;history.scrollTop=history.scrollHeight}
   older.hidden=!threadCursor;threadPanel.hidden=false;
   if(mark){const through=Math.max(0,...data.messages.filter(m=>m.direction==='customer').map(m=>m.id));if(through){await api('admin_read',{conversation:id,through});if(selected===id)void loadList()}}
  }catch(e){if(epoch===threadEpoch)error(e)}finally{older.disabled=false}
 }
 send.onclick=async()=>{
  if(busyReply||!selected)return;const body=reply.value.trim(),id=selected;if(!body||body.length>1000){msg('Enter a reply of 1–1,000 characters.');return}
  if(!pending||pending.id!==id||pending.body!==body)pending={id,body,request:crypto.randomUUID()};
  busyReply=true;send.disabled=true;msg('Sending reply…');
  try{
   const data=await api('admin_reply',{conversation:id,message:body,requestId:pending.request});
   if(!data.stored)throw Error('Reply not confirmed.');
   pending=null;if(selected===id&&reply.value.trim()===body)reply.value='';
   msg('Reply sent to this customer.');await loadThread(false,false);void loadList();
  }catch(e){error(e)}finally{busyReply=false;send.disabled=false}
 };
 $('masPrivateListRefresh').onclick=()=>{void loadList();if(selected)void loadThread(false,true)};
 more.onclick=()=>void loadList(true);older.onclick=()=>void loadThread(true,false);
 $('masPrivateThreadClose').onclick=()=>{if(busyReply)return;if(reply.value.trim()&&!confirm('Discard the unsent reply?'))return;selected=null;threadEpoch++;pending=null;reply.value='';history.replaceChildren();threadPanel.hidden=true};
 window.masPrivateAdminLoad=()=>{if(accessible()){panel.hidden=false;void loadList();if(selected)void loadThread(false,true)}};
 window.masPrivateAdminReset=reset;
 setInterval(()=>{if(accessible()&&!document.hidden){void loadList();if(selected&&!busyReply)void loadThread(false,true)}},20000);
 new MutationObserver(()=>{if($('actions').hidden)reset()}).observe($('actions'),{attributes:true,attributeFilter:['hidden']});
})();
