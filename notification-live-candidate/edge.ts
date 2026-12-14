// Production candidate: intake remains disabled in mas_notify_live_control until verified.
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
  if(data?.action==="send"){
   const msg=typeof data.message==="string"?data.message.trim():"";
   const uuid=(v:unknown)=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
   if(!msg||msg.length>1000||!uuid(data.device)||!uuid(data.requestId))return respond({message:"Invalid inquiry"},400);
   const result=await db("rpc/mas_notify_live_accept","POST",{p_message:msg,p_device:data.device,p_request:data.requestId});
   if(result.status==="disabled")return respond({message:"Store forwarding is not enabled"},503);
   if(result.status==="limited")return respond({message:"Inquiry limit reached. Try again later."},429);
   if(result.status==="duplicate")return respond({stored:true,duplicate:true});
   if(result.status!=="accepted")return respond({message:"Invalid inquiry"},400);
   let delivered=0;
   try{
    const k=await keys();
    const devices=await db("mas_notify_test_devices?select=endpoint,subscription,user_id&limit=10");
    await Promise.allSettled(devices.map(async(d:any)=>{
     if(!validEndpoint(d.endpoint)||d.subscription?.endpoint!==d.endpoint)return;
     const admins=await db("mas_admins?select=user_id&user_id=eq."+encodeURIComponent(d.user_id)+"&limit=1");
     if(!admins?.length)return;
     try{await webpush.sendNotification(d.subscription,JSON.stringify({type:"mas-live"}),{vapidDetails:{subject,publicKey:k.publicKey,privateKey:k.privateKey},TTL:300,timeout:5000});delivered++}
     catch(e:any){if([404,410].includes(e?.statusCode))await db("mas_notify_test_devices?endpoint=eq."+encodeURIComponent(d.endpoint),"DELETE");}
    }));
   }catch(e){console.error("Stored inquiry, push unavailable")}
   return respond({stored:true});
  }
  const user=await admin(req);if(!user)return respond({message:"Admin access required"},403);
  if(data.action==="inbox")return respond({messages:await db("mas_notify_live_inbox?select=id,created_at,message&order=id.desc&limit=100")});
  if(data.action==="status"){const rows=await db("mas_notify_live_control?id=eq.1&select=enabled");return respond({enabled:rows?.[0]?.enabled===true})}
  return respond({message:"Unknown action"},400);
 }catch(e){console.error("Inquiry test request failed");return respond({message:"Inquiry service temporarily unavailable"},503)}
});