import assert from 'node:assert/strict'
import {handle} from './worker/email.ts'
import {randomBytes,createHash} from 'node:crypto'
const entries=new Map()
const env={RUBARU_OWNER:['owner@gmail.com','second@gmail.com'].map(v=>createHash('sha256').update(v).digest('hex')).join(','),RUBARU_VAULT:randomBytes(32).toString('base64'),GRANTS:{
 async head(k){return entries.get(k)},
 async get(k){return entries.get(k)},
 async put(k,v,opts){let x=entries.get(k),c=opts?.onlyIf;if(c?.etagDoesNotMatch&&x||c?.etagMatches&&x?.etag!==c.etagMatches)return null;const o={etag:crypto.randomUUID(),text:async()=>v,json:async()=>JSON.parse(v)};entries.set(k,o);return o}
}}
let code
global.fetch=async(url,init)=>{assert.equal(url,'https://api.resend.com/emails');code=JSON.parse(init.body).text.match(/\d{6}/)[0];return Response.json({id:'test'})}
async function call(data,old=false,cookie='',path='email-auth'){
 const h={'Content-Type':'application/json',origin:'https://example.org',cookie}
 if(old)Object.assign(h,{'oai-authenticated-user-id':'owner','oai-authenticated-user-email':'owner@gmail.com'})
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
const mail='friend@gmail.com',other=await call({op:'send',mail})
assert.equal((await call({op:'send',mail})).status,429)
const friend=await call({op:'verify',mail,code,challenge:other.challenge})
assert.equal((await call({op:'state'},false,friend.cookie)).signed,true)
assert.equal((await call({op:'state'},false,friend.cookie)).owner,false)
console.log('Resend mock tests passed')
assert.equal((await call({op:'send',mail:'person@example.com'})).status,400)
assert.equal((await call({op:'send',mail:'owner@gmail.com.example.com'})).status,400)
const secondMail='SECOND@gmail.com'
const sent2=await call({op:'send',mail:secondMail})
const second=await call({op:'verify',mail:secondMail,code,challenge:sent2.challenge})
assert.equal(second.owner,true)
const api=(cookie,data)=>call(data,false,cookie,'rubaru-api')
const status2=await api(second.cookie,{op:'status'})
assert.equal(status2.admin,true)
const f=await api(friend.cookie,{op:'status'})
assert.equal(f.admin,false)
assert.equal(f.canSetup,false)
for(const op of ['connect','reconnect','verifyDrive'])assert.equal((await api(friend.cookie,{op,account:f.me})).status,403)
const {generate,restore}=await import('./lib/rubaru/secure.ts')
const key=await generate(f.me),identity=key.privateKey.armor()
const sync={op:'deviceSync',account:f.me}
assert.equal((await api(friend.cookie,{...sync,identity})).identity,identity)
assert.equal((await api(second.cookie,sync)).status,403)
assert.equal((await api(second.cookie,{...sync,account:status2.me})).identity,null)
assert.equal((await api(friend.cookie,{...sync,identity:(await generate(f.me)).privateKey.armor()})).identity,identity)
assert.ok(!(await entries.get('device-sync/v1/'+f.me).text()).includes('PRIVATE KEY'))
const fresh=await call({op:'send',mail:'newuser@gmail.com'})
const device1=await call({op:'verify',mail:'newuser@gmail.com',challenge:fresh.challenge,code})
const acc=(await api(device1.cookie,{op:'status'})).me
await api(device1.cookie,{...sync,account:acc,identity})
entries.delete('cooldown/'+createHash('sha256').update('newuser@gmail.com').digest('hex'))
const fresh2=await call({op:'send',mail:'newuser@gmail.com'})
const device2=await call({op:'verify',mail:'newuser@gmail.com',challenge:fresh2.challenge,code})
assert.equal((await restore((await api(device2.cookie,{...sync,account:acc})).identity)).pub,key.pub)
console.log('Both owners, Gmail restriction, isolated key sync, second-device sign-in passed')
