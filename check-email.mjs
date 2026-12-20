import assert from 'node:assert/strict'
import {handle} from './worker/email.ts'
import {randomBytes,createHash} from 'node:crypto'
const entries=new Map()
const env={RUBARU_OWNER:createHash("sha256").update("owner@example.org").digest("hex"),RUBARU_VAULT:randomBytes(32).toString('base64'),GRANTS:{
 async head(k){return entries.get(k)},
 async get(k){return entries.get(k)},
 async put(k,v,opts){let x=entries.get(k),c=opts?.onlyIf;if(c?.etagDoesNotMatch&&x||c?.etagMatches&&x?.etag!==c.etagMatches)return null;const o={etag:crypto.randomUUID(),text:async()=>v,json:async()=>JSON.parse(v)};entries.set(k,o);return o}
}}
let code
global.fetch=async(url,init)=>{assert.equal(url,'https://api.resend.com/emails');code=JSON.parse(init.body).text.match(/\d{6}/)[0];return Response.json({id:'test'})}
async function call(data,old=false,cookie='',path='email-auth'){
 const h={'Content-Type':'application/json',origin:'https://example.org',cookie}
 if(old)Object.assign(h,{'oai-authenticated-user-id':'owner','oai-authenticated-user-email':'owner@example.org'})
 const r=await handle(new Request('https://example.org/'+path,{method:'POST',headers:h,body:JSON.stringify(data)}),env)
 return {...await r.json(),status:r.status,cookie:r.headers.get('set-cookie')||''}
}
const start={op:'send',key:'re_sending_test_key',from:'test@example.org'}
assert.equal((await call(start)).status,403)
const old=await call({op:'status'},true,'','rubaru-api')
const sent=await call(start,true)
const verify={op:'verify',code,challenge:sent.challenge}
assert.equal((await call({...verify,code:code==='000000'?'123456':'000000'},true)).status,400)
const done=await call(verify,true)
assert.match(done.cookie,/HttpOnly/)
assert.equal((await call(verify,true)).status,400)
assert.equal((await call({op:'status'},true,'','rubaru-api')).status,401)
const owner=await call({op:'status'},false,done.cookie,'rubaru-api')
assert.equal(owner.me,old.me);assert.equal(owner.admin,true)
const mail='friend@example.org',other=await call({op:'send',mail})
assert.equal((await call({op:'send',mail})).status,429)
const friend=await call({op:'verify',mail,code,challenge:other.challenge})
assert.equal((await call({op:'state'},false,friend.cookie)).signed,true)
assert.equal((await call({op:'state'},false,friend.cookie)).owner,false)
console.log('Resend mock tests passed')
