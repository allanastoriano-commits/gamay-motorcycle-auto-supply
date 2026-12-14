// TEST ONLY. Deploy to a separate preview origin with its own VAPID keypair.
import webpush from "npm:web-push@3.6.7";
const base=Deno.env.get("SUPABASE_URL")!;
const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const origin=Deno.env.get("MAS_NOTIFY_TEST_ORIGIN")!;
const pub=Deno.env.get("MAS_NOTIFY_TEST_VAPID_PUBLIC")!;
const priv=Deno.env.get("MAS_NOTIFY_TEST_VAPID_PRIVATE")!;
const subject=Deno.env.get("MAS_NOTIFY_TEST_VAPID_SUBJECT")!;
const h={"apikey":service,"Authorization":"Bearer "+service,"Content-Type":"application/json"};
async function db(path:string,method="GET",body?:unknown,prefer="return=representation"){
 const r=await fetch(base+"/rest/v1/"+path,{method,headers:{...h,Prefer:prefer},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
 if(!r.ok)throw new Error("Database request failed");
 const t=await r.text();return t?JSON.parse(t):null;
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
Deno.serve(async req=>{
 const cors={"Access-Control-Allow-Origin":origin||"null","Access-Control-Allow-Headers":"authorization,apikey,content-type","Access-Control-Allow-Methods":"POST,OPTIONS","Vary":"Origin"};
 const respond=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});
 if(!origin||req.headers.get("Origin")!==origin)return respond({message:"Forbidden origin"},403);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return respond({message:"Method not allowed"},405);
 try{
  if(Number(req.headers.get("Content-Length")||0)>8192)return respond({message:"Request too large"},413);
  const reader=req.body?.getReader();if(!reader)return respond({message:"Missing body"},400);
  let size=0;const decoder=new TextDecoder();let raw="";
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192){await reader.cancel();return respond({message:"Request too large"},413)}raw+=decoder.decode(value,{stream:true})}raw+=decoder.decode();
  const data=JSON.parse(raw);
  if(data.action==="send"){
   const msg=typeof data.message==="string"?data.message.trim():"";
   if(!msg||msg.length>1000)return respond({message:"Invalid inquiry"},400);
   await db("rpc/mas_notify_test_accept","POST",{p_message:msg});
   let delivered=0;
   if(pub&&priv&&subject){
    const devices=await db("mas_notify_test_devices?select=endpoint,subscription,user_id&limit=10");
    await Promise.all(devices.map(async(d:any)=>{
     if(!validEndpoint(d.endpoint)||d.subscription?.endpoint!==d.endpoint)return;
     const admins=await db("mas_admins?select=user_id&user_id=eq."+encodeURIComponent(d.user_id)+"&limit=1");
     if(!admins?.length){await db("mas_notify_test_devices?endpoint=eq."+encodeURIComponent(d.endpoint),"DELETE");return}
     try{await webpush.sendNotification(d.subscription,null,{vapidDetails:{subject,publicKey:pub,privateKey:priv},TTL:300,timeout:5000});delivered++}
     catch(e:any){if([404,410].includes(e?.statusCode))await db("mas_notify_test_devices?endpoint=eq."+encodeURIComponent(d.endpoint),"DELETE");}
    })).catch(()=>{});
   }
   return respond({stored:true});
  }
  const user=await admin(req);if(!user)return respond({message:"Admin access required"},403);
  if(data.action==="key"){if(!pub||!priv||!subject)return respond({message:"Push keys not configured"},503);return respond({publicKey:pub})}
  if(data.action==="inbox")return respond({messages:await db("mas_notify_test_inbox?select=id,created_at,message&order=id.desc&limit=100")});
  if(data.action==="subscribe"){
   const s=data.subscription;
   if(!validEndpoint(s?.endpoint)||!/^[-_A-Za-z0-9]{80,100}$/.test(s?.keys?.p256dh||"")||!/^[-_A-Za-z0-9]{20,25}$/.test(s?.keys?.auth||""))return respond({message:"Invalid Chrome Android subscription"},400);
   const existing=await db("mas_notify_test_devices?select=endpoint&user_id=eq."+user+"&limit=10");
   if(existing.length>=5&&!existing.some((d:any)=>d.endpoint===s.endpoint))return respond({message:"Device limit reached"},409);
   await db("mas_notify_test_devices?on_conflict=endpoint","POST",{endpoint:s.endpoint,user_id:user,subscription:{endpoint:s.endpoint,keys:{p256dh:s.keys.p256dh,auth:s.keys.auth}},updated_at:new Date().toISOString()},"resolution=merge-duplicates,return=minimal");
   return respond({registered:true});
  }
  if(data.action==="unsubscribe"){
   if(!validEndpoint(data.endpoint))return respond({message:"Invalid endpoint"},400);
   await db("mas_notify_test_devices?user_id=eq."+user+"&endpoint=eq."+encodeURIComponent(data.endpoint),"DELETE");return respond({removed:true});
  }
  return respond({message:"Unknown action"},400);
 }catch(e){console.error("Inquiry test request failed");return respond({message:"Inquiry service temporarily unavailable"},503)}
});