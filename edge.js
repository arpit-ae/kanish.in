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
const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><link rel="manifest" href="/rubaru/manifest.webmanifest"><meta name="theme-color" content="#6245cf"><title>Rubaru Chat | Private Messages with Google Drive · Kanish</title><meta name="description" content="Sign in to Rubaru with Google to chat one-to-one or in groups. Keep encrypted copies of new messages, photos and voice notes in your own Google Drive."><link rel="canonical" href="https://kanish.in/rubaru"><meta property="og:type" content="website"><meta property="og:url" content="https://kanish.in/rubaru"><meta property="og:title" content="Rubaru Chat by Kanish"><meta property="og:description" content="Chat with friends and keep your own encrypted copies in Google Drive."><meta property="og:image" content="https://kanish.in/rubaru/icon512.png"><meta name="twitter:card" content="summary"><script type="application/ld+json">{"@context":"https://schema.org","@type":"WebApplication","name":"Rubaru","url":"https://kanish.in/rubaru","applicationCategory":"CommunicationApplication","operatingSystem":"Web browser","inLanguage":"en"}</script><link rel="icon" href="/rubaru/favicon.svg"><link rel="stylesheet" href="/rubaru/app.css"><style>#app:not(:has(.entry)) + .start-guide{display:none}body:has(.start-guide):has(.entry){overflow:auto;height:auto}.entry.launch{min-height:calc(100dvh - 90px)}.start-guide{margin:0 auto;padding:20px 24px 36px;max-width:680px;line-height:1.65;color:#32324a}.start-guide summary{cursor:pointer;text-align:center;color:#4d32aa;font-weight:600}.start-guide h2{font-size:1.2rem;margin:26px 0 6px}.start-guide a{color:#5034ac;text-decoration:underline}</style></head><body><div id="app"><main class="entry"><h1>Rubaru Chat</h1><p>Sign in with Google to keep your new messages and attachments in your own Drive. Enable JavaScript to start chatting.</p><a href="/rubaru-guide">Read the Google Drive and privacy guide</a></main></div><details class="start-guide"><summary>Getting started · Chat IDs, groups and Drive storage</summary> <h2>Choose your Google account</h2><p>If you use both work and personal accounts, choose the one you want to keep using for conversations. This account supplies the storage for your private copy. Check the email on the Google consent screen before you continue. If you return on another device, choose the same account to reach your existing profile.</p> <h2>Start a conversation</h2><p>Ask a friend to share their Rubaru Chat ID. It has 24 characters. Copy the entire ID and check the profile before sending a private message. Your friend does not need your Google password or an invitation to your Drive folder.</p> <p>To create a group, select two to seven other people and give the conversation a name that everyone will recognize. A group can include up to eight people counting you. Double check the member list before sharing a photo or voice note.</p> <h2>What happens to a photo?</h2><p>Suppose you send a photo in a group of four. Rubaru saves four encrypted copies, one in each account. When you open that photo later, Rubaru reads the file from your own Drive. If someone removes their file directly from Drive, the other three copies can still be opened.</p> <h2>When delivery pauses</h2><p>Check your internet connection first. If you see a storage warning, check the available space in your Google account and your Rubaru storage limits. Another member may also need to reconnect their account or make room. Retry the waiting message once the issue is resolved.</p> <p>Keep the original Rubaru folder private. Moving or deleting its files can interrupt access to your conversation. Older attachments may still rely on the original account that uploaded them.</p> <p><a href="/rubaru-guide">Read the storage and privacy guide</a> · <a href="/">Visit Kanish</a></p></details><script defer src="/rubaru/app.js"></script></body></html>'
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
