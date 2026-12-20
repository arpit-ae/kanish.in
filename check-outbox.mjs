import assert from 'node:assert/strict'
import {retryOnline,once,putPacket,pendingFor,forget} from './lib/rubaru/outbox.ts'
const browser=new EventTarget()
globalThis.window=browser
let online=false
Object.defineProperty(navigator,'onLine',{get:()=>online})
const rows=new Map()
globalThis.IDBKeyRange={bound:([user])=>user}
globalThis.indexedDB={open(){
 const conn={result:{transaction(){
 const tx={objectStore:()=>({
 put:(packet,key)=>rows.set(key.join(),structuredClone(packet)),
 delete:key=>({result:rows.delete(key.join())}),
 count:key=>({result:Number(rows.has(key.join()))}),
 getAll:user=>({result:Array.from(rows).filter(([k])=>k.startsWith(user+',')).map(([,v])=>v)})
 })}
 queueMicrotask(()=>tx.oncomplete())
 return tx
 }}}
 queueMicrotask(()=>conn.onsuccess())
 return conn
}}
const signal=new AbortController().signal
let attempts=0
const packet={id:'m1',box:'encrypted',at:100,room:'r',file:new Blob(['cipher'])}
await putPacket('a',packet)
assert.equal((await pendingFor('b')).length,0)
const [restored]=await pendingFor('a')
assert.equal(await restored.file.text(),'cipher')
const work=()=>once('a',restored.id,async()=>{if(++attempts===1)throw new TypeError('network lost')})
const done=retryOnline(work,signal,()=>{})
assert.equal(attempts,0)
online=true
browser.dispatchEvent(new Event('online'))
await new Promise(r=>setImmediate(r))
assert.equal(attempts,1)
assert.equal((await pendingFor('a')).length,1)
browser.dispatchEvent(new Event('online'))
await done
await work()
assert.equal(attempts,2)
assert.equal((await pendingFor('a')).length,0)
await assert.rejects(retryOnline(async()=>{throw {code:403}},signal,()=>{}))
console.log('Simulated offline, reconnect, lost request, attachment, account separation and duplicate suppression passed')
