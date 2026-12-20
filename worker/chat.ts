import {storageInfo} from './limits.ts'
import { act, check, limit, Problem } from "../lib/rubaru/model.ts";
import { personal, drive, importLegacy } from "./personal.ts";
import { google, initDrive } from "./drive.ts";

export type Environment = {
  RUBARU_VAULT?: string;
  RUBARU_OWNER?: string;
  LIVE_SIGN?: string;
  index:(op:string,v:any)=>Promise<any>;
  GRANTS?: R2Bucket;
};
const enc = new TextEncoder();
const hex = (data: ArrayBuffer) =>
  Array.from(new Uint8Array(data), (n) => n.toString(16).padStart(2, "0")).join(
    "",
  );
export const sha = async (s: string) =>
  hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
const raw = (s: string) => Uint8Array.from(atob(s), (v) => v.charCodeAt(0));
function as64(x: Uint8Array) {
  let data=""
  for(let i=0;i<x.length;i+=8192)data+=String.fromCharCode(...x.subarray(i,i+8192))
  return btoa(data);
}
const url64 = (x: Uint8Array) =>
  as64(x).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const random = () => url64(crypto.getRandomValues(new Uint8Array(32)));
export async function isOwner(e:Environment,email?:string){
  if(!email || !e.RUBARU_OWNER)return false;
  return e.RUBARU_OWNER.split(",").includes(await sha(email.trim().toLowerCase()))
}
export async function vault(e: Environment) {
  check(e.RUBARU_VAULT && e.GRANTS, "The owner setup is unavailable.", 503);
  const key = await crypto.subtle.importKey(
    "raw",
    raw(e.RUBARU_VAULT),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
  return {
    async seal(label: string, x: object) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const bytes = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv, additionalData: enc.encode(label) },
        key,
        enc.encode(JSON.stringify(x)),
      );
      return as64(iv) + "." + as64(new Uint8Array(bytes));
    },
    async open(label: string, str: string) {
      const [nonce, box] = str.split(".");
      const bytes = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: raw(nonce), additionalData: enc.encode(label) },
        key,
        raw(box),
      );
      return JSON.parse(new TextDecoder().decode(bytes));
    },
  };
}
export async function exchange(params: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams(params),
  });
  check(
    res.ok,
    "Google authorization expired or failed. Sign in again to reconnect your Drive.",
    503,
  );
  const t: any = await res.json();
  check(t.access_token, "Drive did not return an access token", 503);
  return t;
}
const baseHeaders = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};
const reply = (x: any, status = 200, headers = {}) =>
  Response.json(x, { status, headers: { ...baseHeaders, ...headers } });
const cookie='__Host-rubaru-session'
const stateCookie='__Host-rubaru-google'
function lookup(req:Request,name:string){
 return req.headers.get('cookie')?.split(/;\s*/).find(c=>c.startsWith(name+'='))?.slice(name.length+1)
}
function set(name:string,value:string,age:number){
 return name+'='+value+'; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age='+age
}
function redirect(location:string,cookies:string[]=[]){
 const headers=new Headers({...baseHeaders,Location:location})
 for(const c of cookies)headers.append('Set-Cookie',c)
 return new Response(null,{status:303,headers})
}
export async function session(req:Request,e:Environment){
 const encoded=lookup(req,cookie)
 if(encoded)try{
  const value=await (await vault(e)).open('google-session-v1',encoded)
  if(value.exp>Date.now()&&value.sub&&value.email&&value.me)return value
 }catch{}
 return null
}
export async function handle(req:Request,e:Environment){
 const url=new URL(req.url),route=url.pathname
 const back='/rubaru/',redirect_uri=url.origin+'/rubaru/drive-return'
 const safe=await vault(e),bucket=e.GRANTS!
 if(route==='/google'||route==='/drive-return'){
  let reason='configuration'
  try{
   check(req.method==='GET','Method',405)
   const config=await bucket.get('owner/drive.v1')
   check(config,'Missing app client',503)
   const {client_id,client_secret}=await safe.open('drive',await config.text())
   if(route==='/google'){
    const verifier=random(),state=random()
    const params=new URLSearchParams({client_id,redirect_uri,response_type:'code',access_type:'offline',prompt:'select_account consent',state,
     scope:'openid email profile https://www.googleapis.com/auth/drive.file',code_challenge_method:'S256',
     code_challenge:url64(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(verifier))))})
    return redirect('https://accounts.google.com/o/oauth2/v2/auth?'+params,[set(stateCookie,await safe.seal('google-state',{verifier,state,exp:Date.now()+600000}),600)])
   }
   reason='cancelled'
   const code=url.searchParams.get('code')
   const ctx=await safe.open('google-state',lookup(req,stateCookie)||'')
   check(code&&ctx.state===url.searchParams.get('state')&&ctx.exp>Date.now(),'Expired')
   reason='account'
   const token=await exchange({client_id,client_secret,code,code_verifier:ctx.verifier,redirect_uri,grant_type:'authorization_code'})
   const info=await fetch('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+token.access_token}})
   check(info.ok)
   const u:any=await info.json()
   check(typeof u.sub==='string'&&u.sub.length&&typeof u.email==='string'&&u.email_verified===true,'Verified Google account required')
   const email=u.email.trim().toLowerCase()
   const hash=await sha(email)
   const prior=email.endsWith('@gmail.com')?await bucket.get('account/'+hash):null
   const id=prior?(await safe.open('account:'+hash,await prior.text())).id:'google:'+u.sub
   const me=(await sha('rubaru-v1:'+id)).slice(0,24)
   reason='drive'
   const key='personal/'+me,record=await bucket.get(key)
   const old=record?await safe.open(key,await record.text()):null
   check(!old||old.sub===u.sub,'Account mismatch')
   const refresh_token=token.refresh_token||old?.refresh_token
   check(refresh_token,'Offline consent needed')
   const access=await exchange({client_id,client_secret,refresh_token,grant_type:'refresh_token'})
   const link=await initDrive(access.access_token,old)
   check(await bucket.put(key,await safe.seal(key,{client_id,client_secret,refresh_token,sub:u.sub,...link}),{onlyIf:record?{etagMatches:record.etag}:{etagDoesNotMatch:'*'}}),'Concurrent login')
   reason='sync'
   if(prior)await importLegacy(e,me)
   await e.index('login',{uid:me,email,name:String(u.name||'').slice(0,80),now:Date.now()})
   const value=await safe.seal('google-session-v1',{me,email,sub:u.sub,exp:Date.now()+2592000000})
   return redirect(back,[set(cookie,value,2592000),set(stateCookie,'',0)])
  }catch{return redirect(back+'?login='+reason,[set(stateCookie,'',0)])}
 }
 const user=await session(req,e)
 if(route==='/session'){
  if(req.method!=='POST'||req.headers.get('origin')!==url.origin)return reply({error:'Denied'},403)
  if(url.searchParams.has('logout'))return reply({ok:true},200,{'Set-Cookie':set(cookie,'',0)})
  return reply({signed:!!user,owner:!!user&&await isOwner(e,user.email)})
 }
 if(!user)return reply({error:'Sign in with Google'},401)
 return chat(req,e,user)
}
async function chat(req:Request,e:Environment,user:{me:string;email:string}){
 try{
  const me=user.me,admin=await isOwner(e,user.email),url=new URL(req.url)
    check(
      req.method === "POST" && req.headers.get("origin") === url.origin,
      "Origin mismatch",
      403,
    );
    check(
      Number(req.headers.get("content-length")) <= limit + 60000,
      "Request too large",
      413,
    );
    let input: any, blob: Blob | undefined;
    const kind = req.headers.get("content-type") || "";
    if (kind.startsWith("multipart/form-data")) {
      const data = await req.formData(),
        file = data.get("file");
      check(
        file instanceof Blob && file.size <= limit + 16384,
        "Choose a smaller attachment",
        413,
      );
      blob = file;
      input = JSON.parse(String(data.get("json")));
      check(input.op === "send");
    } else {
      check(kind.startsWith("application/json"), "Expected JSON", 415);
      const str = await req.text();
      check(str.length < 23000, "Message too large", 413);
      input = JSON.parse(str);
    }

    if(input.op==="legacyUsers"){
      check(admin,"Owner only",403)
      check(!input.page||typeof input.page==="string"&&input.page.length<4000)
      const archive=(await drive(e,"legacy")).store
      const result=await archive.list({type:"user"},50,input.page)
      return reply({rows:result.rows.map(r=>({uid:r.tags.uid,name:JSON.parse(r.data).name,joined:r.at})),next:result.next})
    }
    if(input.op==="directory"){
      check(admin,"Owner only",403)
      check(!input.after||/^[a-f0-9]{24}$/.test(input.after))
      return reply(await e.index("directory",{after:input.after||""}))
    }
    if(input.op==="status")return reply({me,admin,canSetup:false,demo:false})
    if(input.op==="myDrive"){
      const {token}=await drive(e,me)
      return reply({email:user.email,...await storageInfo(e,me,token,true,input.values)})
    }
    if(input.op==="deviceSync"){
      check(input.account===me,"Account changed. Sign in again.",403)
      const label="device-sync/v1/"+me
      const bucket=e.GRANTS!
      const safe=await vault(e)
      if(input.identity!==undefined){
        check(typeof input.identity==="string"&&input.identity.length<12000&&input.identity.startsWith("-----BEGIN PGP PRIVATE KEY BLOCK-----"),"Invalid identity")
        await bucket.put(label,await safe.seal(label,{identity:input.identity}),{onlyIf:{etagDoesNotMatch:"*"}})
      }
      const record=await bucket.get(label)
      return reply(record?await safe.open(label,await record.text()):{identity:null})
    }

    check(input.account===me,"Account changed. Reload Rubaru.",401)
    const result=await act(personal(e,me,input.kind),me,input,blob)
    if(input.op==="live"){
      check(e.LIVE_SIGN,"Live service unavailable",503)
      const key=await crypto.subtle.importKey("jwk",JSON.parse(e.LIVE_SIGN),{name:"ECDSA",namedCurve:"P-256"},false,["sign"])
      const payload=enc.encode(JSON.stringify({me,room:result.id,exp:Date.now()+900000}))
      const sig=await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},key,payload)
      return reply({protocols:["rubaru",url64(payload),url64(new Uint8Array(sig))]})
    }
    if (result instanceof Blob)
      return new Response(result, {
        headers: { ...baseHeaders, "Content-Type": "application/octet-stream" },
      });
    return reply(result);
  } catch (err) {
    if (err instanceof Problem) return reply({ error: err.message }, err.code);
    if (err instanceof SyntaxError)
      return reply({ error: "Invalid request" }, 400);
    return reply(
      {
        error:
          "The chat service could not complete this request. Please retry.",
      },
      503,
    );
  }
}
