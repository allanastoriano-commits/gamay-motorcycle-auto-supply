(function(){
  'use strict';
  const $=id=>document.getElementById(id), nameInput=$('masPrivateName'), history=$('masPrivateHistory'), status=$('masPrivateStatus'), send=$('masPrivateSend'), older=$('masPrivateOlder'), reset=$('masPrivateReset');
  const keyName='mas_private_name_v1',keyToken='mas_private_token_v1';
  let busy=false,loading=false,next=null,pending=null,context=0,shown=new Set(),answeredQuestion=null;
  function read(key){try{return localStorage.getItem(key)||''}catch{return ''}}
  function getToken(create=false){
    let t=read(keyToken); if(/^[0-9a-f]{64}$/.test(t))return t;
    if(!create)return '';
    t=Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
    localStorage.setItem(keyToken,t);if(read(keyToken)!==t)throw Error('This browser cannot remember your private conversation.');
    return t;
  }
  nameInput.value=read(keyName);
  function note(t){status.textContent=t}
  function getDate(t){return new Date(t).toLocaleString('en-PH',{timeZone:'Asia/Manila',dateStyle:'medium',timeStyle:'short'})}
  async function api(action,token,more={}){
    const r=await fetch(SB_URL+'/functions/v1/mas-private-messaging',{method:'POST',headers:{apikey:SB_KEY,'Content-Type':'application/json'},body:JSON.stringify({action,token,...more}),cache:'no-store',signal:AbortSignal.timeout(25000)});
    const j=await r.json();if(!r.ok)throw Error(j.message||'Messaging is temporarily unavailable.');return j;
  }
  function updateEmpty(){if(!history.children.length){const p=document.createElement('p');p.className='mas-private-empty';p.textContent='No messages yet. Send your first inquiry below.';history.append(p)}}
  function render(rows,append=false){
    if(!append){history.replaceChildren();shown=new Set()}
    history.querySelector('.mas-private-empty')?.remove();
    const frag=document.createDocumentFragment();
    for(const m of [...rows].reverse()){
      if(shown.has(m.id))continue;shown.add(m.id);
      const e=document.createElement('article');e.className='mas-private-message '+(m.direction==='admin'?'mas-store-message':'mas-customer-message');
      const meta=document.createElement('small');meta.textContent=(m.direction==='admin'?'Store admin':'You')+' · '+getDate(m.created_at);
      const p=document.createElement('p');p.textContent=m.message;e.append(meta,p);frag.append(e);
    }
    if(append)history.prepend(frag);else history.append(frag);updateEmpty();
  }
  async function load(append=false,silent=false){
    if(loading)return;const token=getToken();if(!token){if(!silent)note('Send an inquiry to start a private conversation.');updateEmpty();return}
    if(append&&!next)return;
    const generation=context;loading=true;older.disabled=true;
    try{
      const data=await api('customer_history',token,append?{before:next}:{});
      if(context!==generation||getToken()!==token)return;
      if(data.name&&!nameInput.value.trim())nameInput.value=data.name;
      const priorScroll=history.scrollHeight,oldTop=history.scrollTop;
      if(append){render(data.messages,true);next=data.nextCursor;history.scrollTop=history.scrollHeight-priorScroll+oldTop}
      else if(!shown.size||data.messages.some(m=>!shown.has(m.id))){
        render(data.messages,false);next=data.nextCursor;history.scrollTop=history.scrollHeight;
      }else if(!data.messages.length){render([],false);next=null}
      older.hidden=!next;
      if(!silent)note('Conversation updated.');
    }catch(e){if(!silent)note(e.message||'Could not load messages. Try Refresh.')}
    finally{loading=false;older.disabled=false}
  }
  function autoAnswer(q){
    const user=document.createElement('div');user.className='msg user';user.textContent=q;chatBox.append(user);
    const bot=document.createElement('div');bot.className='msg bot';bot.textContent=answerInquiry(q);chatBox.append(bot);chatBox.scrollTop=chatBox.scrollHeight;
  }
  window.sendChat=async function(){
    if(busy)return;const q=chatInput.value.trim(),name=nameInput.value.trim();if(!q)return;
    if(q.length>1000){note('Limit your inquiry to 1,000 characters.');return}
    if(answeredQuestion!==q){autoAnswer(q);answeredQuestion=q}
    if(name.length<2||name.length>80){note('Automatic answer shown above. Enter your name (2–80 characters) and tap Send to send your inquiry privately.');nameInput.focus();return}
    let token;try{token=getToken(true);localStorage.setItem(keyName,name);if(read(keyName)!==name)throw Error('Cannot remember your name on this browser.')}
    catch(e){note(e.message||'Private messaging needs browser storage.');return}
    if(!pending||pending.q!==q||pending.name!==name||pending.token!==token)pending={q,name,token,id:crypto.randomUUID(),answered:false};
    pending.answered=true;
    busy=true;send.disabled=true;reset.disabled=true;note('Sending privately to the store…');
    try{
      const response=await api('customer_send',token,{name,message:q,requestId:pending.id});
      if(!response.stored)throw Error('The store has not confirmed receipt.');
      pending=null;answeredQuestion=null;if(chatInput.value.trim()===q)chatInput.value='';
      note('Inquiry sent. Check this conversation for a personal reply.');
      await load(false,true);
    }catch(e){note((e.message||'Message not confirmed.')+' Tap Send to retry.')}
    finally{busy=false;send.disabled=false;reset.disabled=false}
  };
  $('masPrivateRefresh').onclick=()=>void load(false,false);older.onclick=()=>void load(true,false);
  reset.onclick=()=>{
    if(busy||!confirm('Forget your name and private conversation on this device? You will not be able to recover this conversation here. The store retains its records.'))return;
    try{localStorage.removeItem(keyName);localStorage.removeItem(keyToken)}catch{note('Unable to clear this browser’s saved identity.');return}
    context++;pending=null;answeredQuestion=null;next=null;shown.clear();nameInput.value='';chatInput.value='';history.replaceChildren();chatBox.replaceChildren();older.hidden=true;updateEmpty();note('Saved identity forgotten.');
  };
  const active=()=>!document.hidden&&!$('inquiryPage').classList.contains('hidden');
  let previous=false;
  setInterval(()=>{const visible=active();if(visible&&!previous)void load(false,true);previous=visible},1000);
  setInterval(()=>{if(active())void load(false,true)},15000);
  document.addEventListener('visibilitychange',()=>{if(active())void load(false,true)});
  updateEmpty();
})();
