import {vault,sha,chat,isOwner,type Environment} from './chat.ts'
const config='auth/resend-v1', cookie='__Host-rubaru-session'
const valid=(v:string)=>typeof v==='string'&&v.length<=254&&/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,63}$/.test(v)
const gmail=(v:string)=>valid(v)&&/^[a-z0-9]+(?:[.][a-z0-9]+)*@gmail[.]com$/.test(v)
function json(body:object,status=200,token?:string){
 const headers=new Headers({'Cache-Control':'private, no-store'})
 if(token!==undefined)headers.set('Set-Cookie',cookie+'='+token+'; HttpOnly; Secure; Path=/; SameSite=Lax; Max-Age='+(token?2592000:0))
 return Response.json(body,{status,headers})
}
function pin(){
 const n=new Uint32Array(1)
 do{crypto.getRandomValues(n)}while(n[0]>=4294000000)
 return String(n[0]%1000000).padStart(6,'0')
}
export async function handle(req:Request,e:Environment){
 const url=new URL(req.url),auth=url.pathname==='/email-auth'
 try{
 const bucket=e.GRANTS!
 const safe=await vault(e)
 const now=Date.now()
 const cfg=await bucket.head(config)
 const oldId=req.headers.get('oai-authenticated-user-id')
 const oldMail=req.headers.get('oai-authenticated-user-email')?.trim().toLowerCase()||''
 const owner=!!oldId&&!!oldMail&&await isOwner(e,oldMail)
 const token=req.headers.get('cookie')?.split(/;\s*/).find(c=>c.startsWith(cookie+'='))?.slice(cookie.length+1)
 let user=null
 if(token&&cfg){
  try{const s=await safe.open('session-v1',token);if(s.exp>now&&gmail(s.email)&&s.sync===1)user=s}catch{}
 }
 if(!auth){
  if(!cfg)return chat(req,e)
  if(!user)return json({error:'Please sign in with your email.'},401)
  const h=new Headers(req.headers)
  h.set('oai-authenticated-user-id',user.id)
  h.set('oai-authenticated-user-email',user.email)
  return chat(new Request(req,{headers:h}),e)
 }
 if(req.method!=='POST'||req.headers.get('Origin')!==url.origin||!req.headers.get('content-type')?.startsWith('application/json'))return json({error:'Denied'},403)
 const raw=await req.text()
 if(raw.length>1500)return json({error:'Invalid request'},400)
 const {op,mail,from,key,code,challenge}=JSON.parse(raw)
 if(op==='state'){
   if(!cfg&&oldId&&valid(oldMail)){
    const id=await sha(oldMail)
    await bucket.put('account/'+id,await safe.seal('account:'+id,{id:oldId}),{onlyIf:{etagDoesNotMatch:'*'}})
   }
   return json({enabled:!!cfg,signed:cfg?!!user:!!oldId,owner:cfg?!!user&&await isOwner(e,user.email):owner})
 }
 if(op==='logout')return json({legacy:!cfg},200,'')
 const error=(error:string,status=400)=>json({error},status)
 if(!cfg&&!owner)return error('Only the site owner can activate email login.',403)
 const email=cfg?String(mail||'').trim().toLowerCase():oldMail
 if(!gmail(email))return error('Use a Gmail address ending in @gmail.com.')
 const hash=await sha(email),path='otp/'+hash
 if(op==='send'){
  const settings=cfg?await safe.open(config,await (await bucket.get(config))!.text()):{from:String(from||'').trim().toLowerCase(),key}
  if(!valid(settings.from)||typeof settings.key!=='string'||!/^re_[A-Za-z0-9_-]{10,200}$/.test(settings.key))return error('Check your Resend sender and sending key.')
  const rate='rate/'+await sha(req.headers.get('cf-connecting-ip')||'shared')
  for(const [k,max,period] of [[rate,8,600000],['cooldown/'+hash,1,60000]] as const){
    const previous=await bucket.get(k)
    let r=previous?await previous.json<{until:number;count:number}>():null
    if(!r||r.until<=now)r={until:now+period,count:0}
    if(++r.count>max||!(await bucket.put(k,JSON.stringify(r),{onlyIf:previous?{etagMatches:previous.etag}:{etagDoesNotMatch:'*'}})))return error('Please wait before requesting another code.',429)
  }
  const value=pin(),nonce=crypto.randomUUID()
  const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+settings.key,'Content-Type':'application/json'},body:JSON.stringify({from:'Rubaru <'+settings.from+'>',to:[email],subject:'Your Rubaru login code',text:'Your Rubaru sign-in code is '+value+'. It expires in 5 minutes. Do not share it. If you did not request it, ignore this email.'})})
  if(!response.ok)return error('Resend could not send the code. Check the verified domain, sending key and free quota.',502)
  const data={value,nonce,expires:now+300000,tries:0,setup:cfg?null:settings}
  await bucket.put(path,await safe.seal(path,data))
  return json({challenge:nonce})
 }
 if(op!=='verify'||typeof code!=='string'||!/^\d{6}$/.test(code))return error('Enter the six-digit code.')
 const item=await bucket.get(path)
 if(!item)return error('Request a new code.')
 const data=await safe.open(path,await item.text())
 if(data.used||data.expires<=now||data.tries>=5||data.nonce!==challenge||!!cfg===!!data.setup)return error('Request a new code.')
 const good=data.value===code
 data.tries++
 if(!await bucket.put(path,await safe.seal(path,good||data.tries>=5?{used:true}:data),{onlyIf:{etagMatches:item.etag}}))return error('Code already checked. Try again.')
 if(!good)return error('Incorrect code.')
 const map='account/'+hash,label='account:'+hash
 const candidate=oldId&&email===oldMail?oldId:'email:'+hash
 if(!await bucket.head(map))await bucket.put(map,await safe.seal(label,{id:candidate}),{onlyIf:{etagDoesNotMatch:'*'}})
 const {id}=await safe.open(label,await (await bucket.get(map))!.text())
 if(!cfg){
  if(!owner||id!==oldId)return error('Owner mismatch.',403)
  if(!await bucket.put(config,await safe.seal(config,data.setup),{onlyIf:{etagDoesNotMatch:'*'}}))return error('Reload Rubaru.')
 }
 return json({ok:true,owner:await isOwner(e,email)},200,await safe.seal('session-v1',{id,email,sync:1,exp:now+2592000000}))
 }catch{return json({error:'Sign-in service unavailable. Please retry.'},503)}
}
