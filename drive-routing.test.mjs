import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {indexOp} from './worker/index-store.js'
import {personal} from './worker/personal.ts'
import {vault} from './worker/chat.ts'
import {act} from './lib/rubaru/model.ts'
const db=new DatabaseSync(':memory:')
const storage={sql:{exec:(q,...args)=>({toArray:()=>db.prepare(q).all(...args)})},transactionSync:f=>f()}
const grants=new Map(), files=new Map()
const e={RUBARU_VAULT:btoa('z'.repeat(32)),GRANTS:{get:async key=>grants.get(key)},index:async(op,v)=>indexOp(storage,op,v)}
const a='a'.repeat(24),b='b'.repeat(24),c='c'.repeat(24)
for(const id of [a,b]){
 const key='personal/'+id
 const value=await (await vault(e)).seal(key,{refresh_token:id,folder:'folder_'+id})
 grants.set(key,{etag:id,text:async()=>value})
}
globalThis.fetch=async(url,init={})=>{
 if(url.includes('oauth2.googleapis.com'))return Response.json({access_token:init.body.get('refresh_token')})
 const uid=init.headers.get('Authorization').split(' ')[1]
 assert.ok([a,b].includes(uid))
 const u=new URL(url),id=u.pathname.split('/').pop()
 if(id==='about')return Response.json({storageQuota:{limit:'1000000',usage:'1'}})
 if(id==='folder_'+uid)return Response.json({id,mimeType:'application/vnd.google-apps.folder',capabilities:{canAddChildren:true},appProperties:{rubaru:'v2'}})
 if(id==='files'&&!init.method)return Response.json({files:[]})
 let f=files.get(id)
 if(f)assert.equal(f.parents[0],'folder_'+uid)
 if(init.method==='POST'||init.method==='PATCH'){
 const part=init.body instanceof Blob?await init.body.text():null
 const meta=JSON.parse(part?part.split('\r\n')[3]:init.body)
 const now=new Date().toISOString()
 f={id:crypto.randomUUID(),createdTime:now,...f,...meta,modifiedTime:now,appProperties:{...f?.appProperties,...meta.appProperties}}
 if(part)f.bytes=part.split('\r\n')[7]
 files.set(f.id,f)
 }
 if(!f)return new Response(null,{status:404})
 if(u.searchParams.has('alt'))return new Response(f.bytes)
 return Response.json(f)
}
for(const uid of [a,b])await e.index('create',{id:crypto.randomUUID(),at:1,modified:1,tags:{type:'user',uid},data:'{}'})
const room=crypto.randomUUID()
await e.index('create',{id:room,at:1,modified:1,tags:{type:'room',['u'+a]:'1',['u'+b]:'1'},data:JSON.stringify({people:[a,b],name:''})})
const call=(id,op,p={},blob)=>act(personal(e,id,'photo'),id,{room,op,...p},blob)
const box='A'.repeat(160),nonce=crypto.randomUUID()
const {post:{id}}=await call(a,'send',{nonce,box},new Blob(['photo']))
assert.ok(!db.prepare("SELECT body FROM items WHERE kind='post'").get().body.includes(box))
assert.equal((await call(a,'send',{nonce,box})).post.id,id)
assert.equal(files.size,2)
assert.equal(new Set([...files.values()].map(f=>f.parents[0])).size,2)
const source=files.get(id)
files.delete(id)
assert.equal((await call(b,'history')).posts[0].box,box)
assert.equal(await (await call(b,'media',{id})).text(),'photo')
files.set(id,source)
await assert.rejects(call(c,'history'))
await assert.rejects(call(b,'edit',{id,box}))
const edit='B'.repeat(160)
await call(a,'edit',{id,box:edit})
assert.equal((await call(b,'history')).posts[0].box,edit)
assert.ok(!db.prepare("SELECT body FROM items WHERE kind='post'").get().body.includes(edit))
await call(a,'remove',{id})
assert.equal((await call(b,'history')).posts[0].gone,true)
await assert.rejects(call(b,'media',{id}))
assert.ok([...files.values()].every(f=>f.description===''&&f.appProperties.gone==='1'))
grants.delete('personal/'+b)
await assert.rejects(call(a,'send',{nonce:crypto.randomUUID(),box}))
assert.equal(files.size,2)
console.log('Drive chat checks passed')