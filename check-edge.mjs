import {Miniflare} from 'miniflare'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
const mf=new Miniflare({modules:true,scriptPath:'dist/worker.mjs',compatibilityDate:'2026-05-15',durableObjects:{ROOMS:{className:'RubaruRoom',useSQLite:true},VAULT:{className:'RubaruVault',useSQLite:true}},bindings:{RESEND_KEY:'re_sending_test_key',RUBARU_VAULT:randomBytes(32).toString('base64')}})
try {
 const owner=await mf.dispatchFetch('https://kanish.in/rubaru/owner',{redirect:'manual'})
 assert.equal(owner.status,302)
 assert.equal(owner.headers.get('Location'),'/rubaru/')
 assert.equal((await mf.dispatchFetch('https://kanish.in/rubaru/demo')).status,404)
 for(const path of ['','/','/app.css','/app.js','/favicon.svg']){
 const r=await mf.dispatchFetch('https://kanish.in/rubaru'+path)
 assert.equal(r.status,200);await r.arrayBuffer()
 }
 for(const path of ['session','rubaru-api']){
 const r=await mf.dispatchFetch('https://kanish.in/rubaru/'+path,{method:'POST',headers:{Origin:'https://kanish.in','Content-Type':'application/json','oai-authenticated-user-id':'fake'},body:'{"op":"state"}'})
 if(path==='session')assert.deepEqual(await r.json(),{signed:false,owner:false})
 else assert.equal(r.status,401)
 }
 assert.equal((await mf.dispatchFetch('https://kanish.in/rubaru/email-auth',{method:'POST'})).status,404)
 console.log('Worker routes and authentication passed')
} finally{await mf.dispose()}
