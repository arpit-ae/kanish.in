import {Miniflare} from 'miniflare'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {generateKeyPairSync,sign} from 'node:crypto'
const {publicKey,privateKey}=generateKeyPairSync('ec',{namedCurve:'P-256'})
const src=readFileSync(new URL('live.mjs',import.meta.url),'utf8').replace(/^const pub=.*/,'const pub='+JSON.stringify(publicKey.export({format:'jwk'})))
const mf=new Miniflare({modules:true,script:src,compatibilityDate:'2026-04-01',durableObjects:{ROOMS:{className:'RubaruRoom',useSQLite:true}}})
async function join(me,room,expired=false){
 const data=Buffer.from(JSON.stringify({me,room,exp:Date.now()+(expired?-1000:60000)}))
 const sig=sign("sha256",data,{key:privateKey,dsaEncoding:"ieee-p1363"})
 const r=await mf.dispatchFetch('https://example.org/',{headers:{Origin:"https://kanish.in",Upgrade:'websocket','Sec-WebSocket-Protocol':['rubaru',data.toString('base64url'),sig.toString('base64url')].join(', ')}})
 if(expired)return assert.equal(r.status,403)
 assert.equal(r.status,101);r.webSocket.accept();return r.webSocket
}
try{
 await join('a','one',true)
 const a=await join('a','one'),b=await join('b','one'),c=await join('c','other')
 let leak=false;c.addEventListener('message',()=>leak=true)
 const wait=new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('timeout')),3000);b.addEventListener('message',e=>{clearTimeout(t);resolve(JSON.parse(e.data))})})
 a.send(JSON.stringify({op:'draft',nonce:crypto.randomUUID(),box:'YWJj',author:'other'}))
 assert.equal((await wait).author,'a');await new Promise(r=>setTimeout(r,80));assert.equal(leak,false)
 const burst=[];b.addEventListener("message",e=>burst.push(JSON.parse(e.data).op))
 for(const op of ["draft","draft","sync","sync"])a.send(JSON.stringify({op,nonce:crypto.randomUUID(),box:"YWJj"}))
 await new Promise(r=>setTimeout(r,250));assert.deepEqual(burst,["draft","draft","sync","sync"]);assert.equal(leak,false)
 console.log('WebSocket delivery, identity, expiry and room isolation passed')
 for(const ws of [a,b,c])ws.close()
}finally{await mf.dispose()}
