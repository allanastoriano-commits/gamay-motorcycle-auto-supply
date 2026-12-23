import webpush from "npm:web-push@3.6.7";
const base=Deno.env.get("SUPABASE_URL")!;
const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const origin="https://allanastoriano-commits.github.io";
const subject=origin+"/gamay-motorcycle-auto-supply/";
const h={"apikey":service,"Authorization":"Bearer "+service,"Content-Type":"application/json"};
async function db(path:string,method="GET",body?:unknown,prefer="return=representation"){
 const r=await fetch(base+"/rest/v1/"+path,{method,headers:{...h,Prefer:prefer},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
 if(!r.ok)throw new Error("Database request failed");
 const t=await r.text();return t?JSON.parse(t):null;
}
async function keys(){
 let rows=await db("mas_notify_test_keys?id=eq.1&select=public_key,private_key");
 if(!rows.length){
  const k=webpush.generateVAPIDKeys();
  await db("mas_notify_test_keys?on_conflict=id","POST",{id:1,public_key:k.publicKey,private_key:k.privateKey},"resolution=ignore-duplicates,return=minimal");
  rows=await db("mas_notify_test_keys?id=eq.1&select=public_key,private_key");
 }
 if(!rows.length)throw Error("Test keys unavailable");
 return {publicKey:rows[0].public_key,privateKey:rows[0].private_key};
}
function validEndpoint(value:unknown){
 if(typeof value!=="string"||value.length>2048)return false;
 try{const u=new URL(value);return u.protocol==="https:"&&u.hostname==="fcm.googleapis.com"&&!u.port&&!u.username&&!u.password&&u.pathname.startsWith("/fcm/send/")&&!u.hash&&!u.search}catch{return false}
}
async function admin(req:Request){
 const token=req.headers.get("Authorization");if(!token?.startsWith("Bearer "))return null;
 const r=await fetch(base+"/auth/v1/user",{headers:{apikey:service,Authorization:token},signal:AbortSignal.timeout(8000)});
 if(!r.ok)return null;
 const user=await r.json();
 if(typeof user.id!=="string"||!/^[0-9a-f-]{36}$/i.test(user.id))return null;
 const rows=await db("mas_admins?select=user_id&user_id=eq."+user.id+"&limit=1");
 return rows?.length?user.id:null;
}

const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const tokenValid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{64}$/.test(v);
const clean=(v:unknown,max:number,min=1)=>typeof v==="string"&&v.trim().length>=min&&v.trim().length<=max?v.trim():null;
const cursorValid=(v:unknown)=>v===undefined||(typeof v==="number"&&Number.isSafeInteger(v)&&v>0);
async function digest(token:string){const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("")}
async function threadMessages(id:string,before:unknown){
 const rows=await db("mas_private_live_messages?conversation_id=eq."+id+"&select=id,direction,message,created_at&order=id.desc&limit=51"+(before!==undefined?"&id=lt."+before:""));
 const messages=rows.slice(0,50);return {messages,nextCursor:rows.length>50?messages[messages.length-1].id:null};
}
async function notifyAdmin(){
 try{
  const k=await keys(); const devices=await db("mas_notify_test_devices?select=endpoint,subscription,user_id&limit=10");
  await Promise.allSettled(devices.map(async(d:any)=>{
   if(!validEndpoint(d.endpoint)||d.subscription?.endpoint!==d.endpoint)return;
   const admins=await db("mas_admins?select=user_id&user_id=eq."+encodeURIComponent(d.user_id)+"&limit=1");
   if(!admins?.length)return;
   try{await webpush.sendNotification(d.subscription,JSON.stringify({type:"mas-live"}),{vapidDetails:{subject,publicKey:k.publicKey,privateKey:k.privateKey},TTL:300,timeout:5000});}
   catch(e:any){if([404,410].includes(e?.statusCode))await db("mas_notify_test_devices?endpoint=eq."+encodeURIComponent(d.endpoint),"DELETE")}
  }));
 }catch{console.error("Private message stored; alert unavailable")}
}
Deno.serve(async req=>{
 const cors={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization,apikey,content-type","Access-Control-Allow-Methods":"POST,OPTIONS","Vary":"Origin"};
 const respond=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});
 if(req.headers.get("Origin")!==origin)return respond({message:"Forbidden origin"},403);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return respond({message:"Method not allowed"},405);
 try{
  if(Number(req.headers.get("Content-Length")||0)>8192)return respond({message:"Request too large"},413);
  const reader=req.body?.getReader();if(!reader)return respond({message:"Missing body"},400);
  let size=0;const decoder=new TextDecoder();let raw="";
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192){await reader.cancel();return respond({message:"Request too large"},413)}raw+=decoder.decode(value,{stream:true})}
  raw+=decoder.decode();let data:any;try{data=JSON.parse(raw)}catch{return respond({message:"Invalid request"},400)}
  if(!data||typeof data!=="object")return respond({message:"Invalid request"},400);
  if(data.action==="customer_send"||data.action==="customer_history"){
   if(!tokenValid(data.token))return respond({message:"Conversation key required"},400);
   const hash=await digest(data.token);
   if(data.action==="customer_send"){
    const name=clean(data.name,80,2),msg=clean(data.message,1000);
    if(!name||!msg||!uuid(data.requestId))return respond({message:"Enter your name and a valid message"},400);
    const result=await db("rpc/mas_private_live_customer_send","POST",{p_hash:hash,p_name:name,p_message:msg,p_request:data.requestId});
    if(result.status==="limited")return respond({message:"Message limit reached. Try again later."},429);
    if(result.status==="duplicate")return respond({stored:true,duplicate:true,id:result.id});
    if(result.status!=="accepted")return respond({message:"Invalid inquiry"},400);
    await notifyAdmin();
    return respond({stored:true,id:result.id});
   }
   if(!cursorValid(data.before))return respond({message:"Invalid cursor"},400);
   const rows=await db("mas_private_live_conversations?token_hash=eq."+hash+"&select=id,customer_name&limit=1");
   if(!rows.length)return respond({name:null,messages:[],nextCursor:null});
   return respond({name:rows[0].customer_name,...await threadMessages(rows[0].id,data.before)});
  }
  if(!await admin(req))return respond({message:"Admin access required"},403);
  if(data.action==="admin_list"){
   if(!cursorValid(data.before))return respond({message:"Invalid cursor"},400);
   const rows=await db("mas_private_live_conversations?select=id,customer_name,last_activity,last_message,last_direction,last_message_id,last_customer_message_id,admin_read_through&order=last_message_id.desc&limit=51"+(data.before!==undefined?"&last_message_id=lt."+data.before:""));
   const conversations=rows.slice(0,50);return respond({conversations,nextCursor:rows.length>50?conversations[conversations.length-1].last_message_id:null});
  }
  if(!uuid(data.conversation))return respond({message:"Invalid conversation"},400);
  if(data.action==="admin_thread"){
   if(!cursorValid(data.before))return respond({message:"Invalid cursor"},400);
   const rows=await db("mas_private_live_conversations?id=eq."+data.conversation+"&select=id,customer_name&limit=1");
   if(!rows.length)return respond({message:"Conversation not found"},404);
   return respond({conversation:rows[0],...await threadMessages(data.conversation,data.before)});
  }
  if(data.action==="admin_reply"){
   const msg=clean(data.message,1000);
   if(!msg||!uuid(data.requestId))return respond({message:"Enter a valid reply"},400);
   const result=await db("rpc/mas_private_live_admin_reply","POST",{p_conversation:data.conversation,p_message:msg,p_request:data.requestId});
   if(result.status==="not_found")return respond({message:"Conversation not found"},404);
   if(!["accepted","duplicate"].includes(result.status))return respond({message:"Invalid reply"},400);
   return respond({stored:true,id:result.id,duplicate:result.status==="duplicate"});
  }
  if(data.action==="admin_read"){
   if(typeof data.through!=="number"||!Number.isSafeInteger(data.through)||data.through<0)return respond({message:"Invalid read marker"},400);
   const ok=await db("rpc/mas_private_live_admin_read","POST",{p_conversation:data.conversation,p_through:data.through});
   return ok===true?respond({marked:true}):respond({message:"Conversation not found"},404);
  }
  return respond({message:"Unknown action"},400);
 }catch{console.error("Private messaging request failed");return respond({message:"Messaging is temporarily unavailable. Try again."},503)}
});
