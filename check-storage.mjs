import {chat,vault} from './worker/chat.ts'
import {createHash,randomBytes} from 'node:crypto'
import assert from 'node:assert/strict'
const owner="owner@example.com",origin="https://example.com",rows=new Map()
const env={RUBARU_OWNER:createHash('sha256').update(owner).digest('hex'),RUBARU_VAULT:randomBytes(32).toString('base64'),GRANTS:{
 async get(k){return rows.get(k)},
 async put(k,v,opts){const old=rows.get(k),c=opts?.onlyIf
 if(c?.etagMatches&&old?.etag!==c.etagMatches||c?.etagDoesNotMatch&&old)return null
 const rec={etag:crypto.randomUUID(),text:async()=>v}
 rows.set(k,rec);return rec}
}}
const safe=await vault(env)
const original=await safe.seal('drive',{client_id:'12345678.apps.googleusercontent.com',client_secret:'fake-only-secret',driveId:'primary',folder:'test-folder',refresh_token:'primary'})
await env.GRANTS.put('owner/drive.v1',original)
global.fetch=async(url,opt)=>{
 if(url.includes('oauth2.googleapis.com')){
 const p=new URLSearchParams(opt.body)
 return Response.json({access_token:p.get('refresh_token')||p.get('code'),refresh_token:p.get('code')})
 }
 assert.ok(url.includes('about?fields='))
 const id=opt.headers.get('Authorization').slice(7)
 return Response.json({user:{permissionId:id,emailAddress:id+'@example.com'},storageQuota:{limit:'1000',usage:'875',usageInDrive:'100'}})
}
const headers=(email=owner)=>({origin,'Content-Type':'application/json','oai-authenticated-user-id':'id','oai-authenticated-user-email':email})
const send=(data,email)=>chat(new Request(origin+'/rubaru-api',{method:'POST',headers:headers(email),body:JSON.stringify(data)}),env)
const manage=async(action,id,percent)=>(await send({op:'storage',action,id,percent})).json()
async function link(code,id){
 const r=await send({op:'addStorage',id})
 if(r.status!==200)return r.status
 const url=new URL((await r.json()).url)
 const cb=await chat(new Request(origin+'/drive-return?code='+code+'&state='+url.searchParams.get('state'),{headers:{...headers(),cookie:r.headers.get('set-cookie')}}),env)
 return new URL(cb.headers.get('location'),origin).searchParams.get('result')
}
for(const op of ['storage','addStorage'])assert.equal((await send({op,action:'list'},'visitor@example.com')).status,403)
assert.equal((await manage('refresh','primary')).slots[0].stats.used,875)
assert.equal(await link('primary'),'duplicate')
assert.equal(await link('test1'),'linked')
const id=(await manage('list')).slots[1].id
assert.equal(await link('test2',id),'mismatch')
assert.equal(await link('test1',id),'linked')
assert.equal((await manage('pause',id)).slots[1].paused,true)
assert.equal((await manage('resume',id)).slots[1].paused,false)
assert.equal((await manage('limit',id,90)).slots[1].threshold,90)
for(const percent of [0,101,2.5])assert.equal((await send({op:'storage',action:'limit',id,percent})).status,400)
for(let i=2;i<=99;i++)assert.equal(await link('test'+i),'linked')
assert.equal(await link('test100'),409)
const list=await manage('list')
assert.equal(list.slots.length,100)
assert.ok(!JSON.stringify(list).includes('token'))
assert.equal((await send({op:'storage',action:'remove',id:'primary'})).status,403)
assert.equal((await manage('remove',id)).slots.length,99)
assert.equal(await rows.get('owner/drive.v1').text(),original)
console.log('100 slots, overflow, owner protection, duplicate, reconnect, alert, pause, unlink and primary isolation passed')
