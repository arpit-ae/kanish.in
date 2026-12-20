import { act, check, limit, Problem } from "../lib/rubaru/model.ts";
import { google, initDrive, checkFolder, repo } from "./drive.ts";

type Client = { client_id: string; client_secret: string };
type Grant = Client & {
  refresh_token: string;
  folder: string;
  driveId: string;
};
export type Environment = {
  RUBARU_VAULT?: string;
  RUBARU_OWNER?: string;
  LIVE_SIGN?: string;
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
async function exchange(params: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams(params),
  });
  check(
    res.ok,
    "Google authorization expired or failed. Ask the owner to reconnect Drive.",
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
const cookie = "__Host-rubaru_drive=";
const grantName = "owner/drive.v1";
const indexKey="owner/storage.v1"
type Stats={email:string;limit:number|null;used:number|null;drive:number|null;checked:number}
type Slot={id:string;driveId:string;token?:string;stats?:Stats;paused?:boolean;error?:boolean;threshold?:number}
async function quota(token:string){
 const a:any=await (await google(token,"https://www.googleapis.com/drive/v3/about?fields=user(permissionId,emailAddress),storageQuota(limit,usage,usageInDrive)")).json()
 check(a.user?.permissionId,"Google account identity unavailable",409)
 const bytes=(x:unknown)=>typeof x==="string"&&/^\d+$/.test(x)?Number(x):null
 return {driveId:String(a.user.permissionId),stats:{email:String(a.user.emailAddress||""),limit:bytes(a.storageQuota?.limit),used:bytes(a.storageQuota?.usage),drive:bytes(a.storageQuota?.usageInDrive),checked:Date.now()}}
}
async function storage(e:Environment){
 const safe=await vault(e),bucket=e.GRANTS!
 const primary=await bucket.get(grantName)
 check(primary,"Connect your primary Drive first.",409)
 const main:Grant=await safe.open("drive",await primary.text())
 async function read(){
  const file=await bucket.get(indexKey)
  const slots:Slot[]=file?await safe.open(indexKey,await file.text()):[{id:"primary",driveId:main.driveId}]
  check(slots[0]?.driveId===main.driveId,"Primary identity changed.",409)
  return {slots,file}
 }
 async function update(change:(slots:Slot[])=>void){
  for(let n=0;n<5;n++){
   const {slots,file}=await read()
   change(slots)
   check(slots.length<=100,"100 Drive accounts already connected.",409)
   const sealed=await safe.seal(indexKey,slots)
   if(await bucket.put(indexKey,sealed,{onlyIf:file?{etagMatches:file.etag}:{etagDoesNotMatch:"*"}}))return slots
  }
  throw new Problem("Dashboard busy. Refresh and retry.",409)
 }
 const view=(slots:Slot[])=>({max:100,slots:slots.map(({id,stats,paused,error,threshold})=>({id,stats,paused:!!paused,error:!!error,threshold:threshold??85}))})
 function find(slots:Slot[],id:string){
  const slot=slots.find(x=>x.id===id)
  check(slot,"Drive no longer connected.",404)
  return slot
 }
 async function manage(input:any){
  const {id,action}=input
  const {slots}=await read()
  if(action==="list")return view(slots)
  const old=find(slots,id)
  if(action==="refresh"){
   check(!old.paused,"Resume monitoring first.",409)
   let result:Stats|undefined
   try{
    const oauth=await exchange({client_id:main.client_id,client_secret:main.client_secret,refresh_token:old.token||main.refresh_token,grant_type:"refresh_token"})
    const info=await quota(oauth.access_token)
    check(info.driveId===old.driveId,"Reconnect the same Google account.",409)
    result=info.stats
   }catch{}
   return view(await update(rows=>{
    const x=find(rows,id)
    if(x.paused||x.token!==old.token)return
    x.error=!result
    if(result)x.stats=result
   }))
  }
  return view(await update(rows=>{
   const x=find(rows,id)
   if(action==="limit"){
    check(Number.isInteger(input.percent)&&input.percent>=1&&input.percent<=100,"Choose 1–100%.")
    x.threshold=input.percent
    return
   }
   check(id!=="primary","Primary chat Drive is protected.",403)
   if(action==="remove")rows.splice(rows.indexOf(x),1)
   else if(action==="pause"||action==="resume")x.paused=action==="pause"
   else throw new Problem("Unknown action",400)
  }))
 }
 async function begin(target:string){
  const {slots}=await read()
  if(target==="new")check(slots.length<100,"100 accounts already connected.",409)
  else {check(target!=="primary","Use primary reconnect.",409);find(slots,target)}
  return {client_id:main.client_id,client_secret:main.client_secret}
 }
 async function finish(target:string,access:string,token:string){
  const info=await quota(access)
  if(target==="new"&&(await read()).slots.some(x=>x.driveId===info.driveId))return "duplicate"
  if(target!=="new"&&find((await read()).slots,target).driveId!==info.driveId)return "mismatch"
  await update(rows=>{
   if(target==="new"){
    check(!rows.some(x=>x.driveId===info.driveId),"Already connected",409)
    rows.push({...info,id:crypto.randomUUID(),token})
   }else{
    const x=find(rows,target)
    check(x.id!=="primary"&&x.driveId===info.driveId,"Account mismatch",409)
    Object.assign(x,{token,stats:info.stats,error:false,paused:false})
   }
  })
  return "linked"
 }
 return {manage,begin,finish}
}

let cache: { etag: string; access: string; until: number } | undefined;
export async function chat(req: Request, e: Environment) {
  const url = new URL(req.url),
    callback = url.pathname === "/drive-return";
  const done = (flag: string) =>
    new Response(null, {
      status: 303,
      headers: {
        ...baseHeaders,
        Location: "/rubaru/owner?result=" + flag,
        "Set-Cookie":
          cookie + "; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0",
      },
    });
  try {
    const uid = req.headers.get("oai-authenticated-user-id");
    check(uid, "Please sign in again", 401);
    const email = req.headers
      .get("oai-authenticated-user-email")
      ?.trim()
      .toLowerCase();
    const admin = await isOwner(e,email);
    const me = (await sha("rubaru-v1:" + uid)).slice(0, 24);
    const redirect_uri = url.origin + "/rubaru/drive-return";
    const canSetup = !!(e.GRANTS && e.RUBARU_VAULT && e.RUBARU_OWNER);
    if (callback) {
      check(admin && canSetup && req.method === "GET", "Owner only", 403);
      const value = req.headers
        .get("cookie")
        ?.split(/;\s*/)
        .find((c) => c.startsWith(cookie))
        ?.slice(cookie.length);
      if (!value || !url.searchParams.get("code")) return done("cancelled");
      const safe = await vault(e);
      const { client_id, client_secret, verifier, state, expires, owner, target } =
        await safe.open("oauth", value);
      check(
        owner === me &&
          expires > Date.now() &&
          state === url.searchParams.get("state"),
        "Approval expired",
      );
      const t = await exchange({
        client_id,
        client_secret,
        code_verifier: verifier,
        redirect_uri,
        code: url.searchParams.get("code")!,
        grant_type: "authorization_code",
      });
      check(t.refresh_token, "Offline permission is required");
      const old = await e.GRANTS!.get(grantName);
      const prior: Grant | undefined = old
        ? await safe.open("drive", await old.text())
        : undefined;
      if (prior && prior.client_id !== client_id) return done("original");
      // Check actual offline access before saving a grant. Never replace a
      // working connection with an authorization that cannot be renewed.
      const offline = await exchange({client_id,client_secret,grant_type:"refresh_token",refresh_token:t.refresh_token})
      if(target)return done(await (await storage(e)).finish(target,offline.access_token,t.refresh_token))
      const link = await initDrive(offline.access_token, prior);
      const sealed = await safe.seal("drive", {
        client_id,
        client_secret,
        refresh_token: t.refresh_token,
        ...link,
      });
      await e.GRANTS!.put(grantName, sealed);
      cache = undefined;
      return done("connected");
    }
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
    if(input.op==="storage"){
      check(admin&&canSetup,"Owner only",403)
      return reply(await (await storage(e)).manage(input))
    }
    if (input.op === "connect" || input.op === "reconnect" || input.op==="addStorage") {
      check(admin && canSetup, "Owner only", 403);
      let {client_id,client_secret}=input
      let target:string|undefined
      if(input.op==="addStorage"){
        target=String(input.id||"new")
        const credentials=await (await storage(e)).begin(target)
        client_id=credentials.client_id
        client_secret=credentials.client_secret
      }
      if(input.op==="reconnect"){
        const existing=await e.GRANTS!.get(grantName)
        check(existing,"Start with the Google OAuth client file.",409)
        const saved:Grant=await (await vault(e)).open("drive",await existing.text())
        client_id=saved.client_id
        client_secret=saved.client_secret
      }
      check(
        typeof client_id === "string" &&
          /^[a-z0-9.-]{8,190}\.apps\.googleusercontent\.com$/.test(client_id) &&
          typeof client_secret === "string" &&
          client_secret.length >= 12 &&
          client_secret.length < 250,
        "Choose a Google Web application client JSON file",
      );
      const verifier = random(),
        state = random();
      const safe = await vault(e);
      const encrypted = await safe.seal("oauth", {
        client_id,
        client_secret,
        owner: me,
        target,
        verifier,
        state,
        expires: Date.now() + 600000,
      });
      const p = new URLSearchParams({
        client_id,
        redirect_uri,
        response_type: "code",
        state,
        scope: "https://www.googleapis.com/auth/drive.file",
        access_type: "offline",
        prompt: "consent select_account",
        code_challenge_method: "S256",
        code_challenge: url64(
          new Uint8Array(
            await crypto.subtle.digest("SHA-256", enc.encode(verifier)),
          ),
        ),
      });
      return reply(
        { url: "https://accounts.google.com/o/oauth2/v2/auth?" + p },
        200,
        {
          "Set-Cookie":
            cookie +
            encrypted +
            "; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=600",
        },
      );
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
    const file = canSetup ? await e.GRANTS!.get(grantName) : null;
    if (input.op === "status")
      return reply({ me, admin, canSetup:admin && canSetup, demo: !file });
    const verify=input.op==="verifyDrive"
    if(verify)check(admin,"Owner only",403)
    check(input.account === me, "Account changed. Reload Rubaru.", 401);
    check(file, "Drive is not connected", 503);
    const grant: Grant = await (
      await vault(e)
    ).open("drive", await file.text());
    if (verify || !cache || cache.etag !== file.etag || cache.until < Date.now()) {
      const { client_id, client_secret, refresh_token } = grant;
      const t = await exchange({
        client_id,
        client_secret,
        refresh_token,
        grant_type: "refresh_token",
      });
      await checkFolder(t.access_token,grant.folder)
      cache = {
        etag: file.etag,
        access: t.access_token,
        until: Date.now() + (t.expires_in - 120) * 1000,
      };
    }
    if(verify){
      await repo(cache.access,grant.folder).list({type:"room",["u"+me]:"1"},1)
      return reply({verified:true,folder:grant.folder})
    }
    const result = await act(repo(cache.access, grant.folder), me, input, blob);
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
    if (callback) return done(err instanceof Problem && err.code===409?"original":err instanceof Problem && err.code===503?"permission":"failed");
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
