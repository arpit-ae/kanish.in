import {indexOp} from './worker/index-store.js'
import {handle,session,isOwner} from './worker/chat.ts'
import live from './relay/live.mjs'
export {RubaruRoom} from './relay/live.mjs'
import assets from './dist/assets.js'
import {DurableObject} from 'cloudflare:workers'
export class RubaruVault extends DurableObject {
 async index(op,v){return indexOp(this.ctx.storage,op,v)}
 async readRecord(k){return await this.ctx.storage.get(k)??null}
 async writeRecord(k,value,c){
  return this.ctx.storage.transaction(async tx=>{
   const previous=await tx.get(k)
   if(c?.etagDoesNotMatch==='*'&&previous||c?.etagMatches&&previous?.etag!==c.etagMatches)return null
   const row={value,etag:crypto.randomUUID()}
   await tx.put(k,row)
   return row.etag
  })
 }
}
function adapter(stub){
 return {head:k=>stub.readRecord(k),async get(k){
  const r=await stub.readRecord(k)
  return r&&{etag:r.etag,text:async()=>r.value,json:async()=>JSON.parse(r.value)}
 },put:(k,v,o)=>stub.writeRecord(k,v,o?.onlyIf??null)}
}
const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><link rel="manifest" href="/rubaru/manifest.webmanifest"><meta name="theme-color" content="#6245cf"><title>Rubaru Chat | Private Messages with Google Drive · Kanish</title><meta name="description" content="Sign in to Rubaru with Google to chat one-to-one or in groups. Keep encrypted copies of new messages, photos and voice notes in your own Google Drive."><link rel="canonical" href="https://kanish.in/rubaru"><meta property="og:type" content="website"><meta property="og:url" content="https://kanish.in/rubaru"><meta property="og:title" content="Rubaru Chat by Kanish"><meta property="og:description" content="Chat with friends and keep your own encrypted copies in Google Drive."><meta property="og:image" content="https://kanish.in/rubaru/icon512.png"><meta name="twitter:card" content="summary"><script type="application/ld+json">{"@context":"https://schema.org","@type":"WebApplication","name":"Rubaru","url":"https://kanish.in/rubaru","applicationCategory":"CommunicationApplication","operatingSystem":"Web browser","inLanguage":"en"}</script><link rel="icon" href="/rubaru/favicon.svg"><link rel="stylesheet" href="/rubaru/app.css"></head><body><div id="app"><main><h1>Rubaru Chat</h1><p>Sign in with Google to keep your new messages and attachments in your own Drive. Enable JavaScript to start chatting.</p><a href="/rubaru-guide">Read the Google Drive and privacy guide</a></main></div><script defer src="/rubaru/app.js"></script></body></html>'
export default {async fetch(req,env){
 const url=new URL(req.url)
 if(url.hostname!=='kanish.in'||!/^\/rubaru(\/|$)/.test(url.pathname))return new Response(null,{status:404})
 if(url.protocol!=='https:'){url.protocol='https:';return Response.redirect(url,308)}
 const p=url.pathname.slice(7)||'/'
 if(p==='/live')return live.fetch(req,env)
 if(['/google','/session','/drive-return','/rubaru-api','/owner'].includes(p)){
   const stub=env.VAULT.get(env.VAULT.idFromName("private"))
   const e={...env,GRANTS:adapter(stub),index:(op,v)=>stub.index(op,v)}
   if(p==='/owner'){
    const user=await session(req,e)
    if(!user||!await isOwner(e,user.email))return new Response(null,{status:302,headers:{Location:'/rubaru/','Cache-Control':'no-store'}})
   }else{
    url.pathname=p
    return handle(new Request(url,req),e)
   }
 }
 if(['/','/owner'].includes(p))return new Response(html,{headers:{'X-Robots-Tag':p==='/owner'?'noindex, nofollow, noarchive':'index, follow','X-Content-Type-Options':'nosniff','Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; connect-src 'self' wss://kanish.in; img-src 'self' data: blob:; media-src blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'"}})
 const file=p.slice(1)
 if(!Object.hasOwn(assets,file))return new Response(null,{status:404})
 return new Response(Uint8Array.from(atob(assets[file]),c=>c.charCodeAt(0)),{encodeBody:'manual',headers:{'Content-Encoding':'gzip','Content-Type':file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.webmanifest')?'application/manifest+json':file.endsWith('.png')?'image/png':'image/svg+xml','Cache-Control':'no-cache'}})
}}
