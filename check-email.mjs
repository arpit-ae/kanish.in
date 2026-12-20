// The legacy endpoint must stay disabled. Exercise Google sign-in in the real Worker runtime using local OAuth fixtures.
import {Miniflare} from 'miniflare'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {randomBytes,createHash} from 'node:crypto'
import {vault} from './worker/chat.ts'
const env={RUBARU_VAULT:randomBytes(32).toString('base64'),RUBARU_OWNER:createHash('sha256').update('admin@gmail.com').digest('hex')}
const safe=await vault({...env,GRANTS:{}})
const legacy=await safe.seal('drive',{client_id:'local.apps.googleusercontent.com',client_secret:'example-only'})
const src=readFileSync("dist/worker.mjs","utf8")
const mf=new Miniflare({modules:true,script:src,compatibilityDate:'2026-05-15',bindings:env,durableObjects:{ROOMS:{className:'RubaruRoom',useSQLite:true},VAULT:{className:'RubaruVault',useSQLite:true}},outboundService:async req=>{
 const url=new URL(req.url)
 const name=req.headers.get('authorization')?.slice(7)
 if(url.hostname==='oauth2.googleapis.com'){
  const form=new URLSearchParams(await req.text())
  const id=form.get('code')||form.get('refresh_token')
  return Response.json({access_token:id,refresh_token:id,expires_in:3600})
 }
 if(url.hostname==='openidconnect.googleapis.com')return Response.json({email:name+'@gmail.com',name,sub:name,email_verified:true})
 if(url.pathname.endsWith('/about'))return Response.json({user:{permissionId:name}})
 return Response.json({id:'folderid_'+name,shared:false,trashed:false,mimeType:'application/vnd.google-apps.folder',capabilities:{canAddChildren:true},appProperties:{rubaru:'v2'}})
}})
const base='https://kanish.in/rubaru/'
async function login(name){
 const r=await mf.dispatchFetch(base+'google',{redirect:'manual'})
 const auth=new URL(r.headers.get('location'))
 assert.equal(auth.hostname,'accounts.google.com')
 const cb=await mf.dispatchFetch(base+'drive-return?code='+name+'&state='+auth.searchParams.get('state'),{redirect:'manual',headers:{cookie:r.headers.get('set-cookie').split(';')[0]}})
 assert.equal(cb.headers.get('location'),'/rubaru/')
 return cb.headers.get('set-cookie').split(';')[0]
}
const api=(cookie,op)=>mf.dispatchFetch(base+'rubaru-api',{method:'POST',headers:{cookie,origin:'https://kanish.in','content-type':'application/json'},body:JSON.stringify({op})})
try{
 const ns=await mf.getDurableObjectNamespace('VAULT')
 const stub=ns.get(ns.idFromName('private'))
 await stub.writeRecord('owner/drive.v1',legacy,null)
 const admin=await login('admin'),visitor=await login('visitor')
 assert.equal((await api(visitor,'directory')).status,403)
 const r=await api(admin,'directory')
 assert.equal(r.status,200)
 assert.equal((await r.json()).total,2)
 console.log('Local Worker OAuth callback, SQL and restricted directory passed')
}finally{await mf.dispose()}
