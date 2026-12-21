import {storageInfo,enforce} from './limits.ts'
import {check,Problem,okFile,type Repo,type Row} from '../lib/rubaru/model.ts'
import {repo,checkFolder} from './drive.ts'
import {vault,exchange,type Environment} from './chat.ts'
const cache=new Map<string,{token:string,until:number,etag:string,folder:string}>()
export async function drive(e:Environment,id:string){
 const key=id==='legacy'?'owner/drive.v1':'personal/'+id
 const file=await e.GRANTS!.get(key)
 check(file,'Connect Google Drive again.',409)
 let info=cache.get(key)
 if(!info||info.etag!==file.etag||info.until<Date.now()){
  const g=await (await vault(e)).open(id==='legacy'?'drive':key,await file.text())
  const token=await exchange({client_id:g.client_id,client_secret:g.client_secret,refresh_token:g.refresh_token,grant_type:'refresh_token'})
  await checkFolder(token.access_token,g.folder)
  info={etag:file.etag,token:token.access_token,folder:g.folder,until:Date.now()+Math.min(600000,(token.expires_in||3600)*1000-120000)}
  if(cache.size>=64)cache.clear()
  cache.set(key,info)
 }
 return {store:repo(info.token,info.folder),token:info.token}
}
export async function importLegacy(e:Environment,me:string){
 const key='imported/'+me
 if(await e.GRANTS!.head(key))return
 const old=(await drive(e,'legacy')).store
 const row=(await old.list({type:'user',uid:me},1)).rows[0]
 if(row){
  await e.index('create',row)
  let cursor:string|undefined
  do{
   const page=await old.list({type:'room',['u'+me]:'1'},100,cursor)
   for(const r of page.rows){
    if(!JSON.parse(r.data).people.includes(me))continue
    r.tags.archive='1'
    await e.index('create',r)
   }
   cursor=page.next
  }while(cursor)
 }
 await e.GRANTS!.put(key,'1')
}
export function personal(e:Environment,me:string,kind?:string):Repo{
 const index=e.index
 const local=async(id:string):Promise<Row>=>{
  const r=await index('read',{id})
  check(r,'Chat or message unavailable',404)
  return r
 }
 type Routed = Row & {copies?:Record<string,string>}
 async function hydrate(r:Routed,store:Repo):Promise<Row>{
  if(!r.copies||r.tags.gone==='1')return r
  const id=r.copies[me]
  check(id,'Not a participant',403)
  const file=await store.read(id)
  check(file.id===id&&file.tags.type==='post'&&file.tags.room===r.tags.room&&
    file.tags.author===r.tags.author&&file.tags.nonce===r.tags.nonce,'Wrong Drive copy',409)
  return {...r,data:file.data,tags:{...r.tags,...(file.tags.gone==='1'?{gone:'1'}:{})}}
 }
 async function archived(room:string){
  const r=await local(room)
  return r.tags.type==='room'&&r.tags.archive==='1'&&r.tags['u'+me]==='1'
 }
 return {
  async list(tags,limit,cursor,users){
   const offset=Number(cursor||0)
   const isOld=cursor?.startsWith('old:')
   if(!isOld)check(Number.isSafeInteger(offset)&&offset>=0&&offset<100000000,'Invalid page')
   const result=isOld?{rows:[]}:await index('list',{tags,limit,users,offset,me})
   if(users&&result.rows.length<users.length){
    const missing=users.filter(id=>!result.rows.some((r:Row)=>r.tags.uid===id))
    const prior=await (await drive(e,'legacy')).store.list({type:'user'},24,undefined,missing)
    for(const r of prior.rows)result.rows.push(await index('create',r))
   }
   if(tags.type==='post'){
    for(const row of result.rows){
     if(!row.copies&&row.tags.driveEdit==='1'&&row.tags.gone!=='1'){
      const file=await (await drive(e,row.tags.author)).store.read(row.id)
      check(file.tags.room===row.tags.room&&file.tags.author===row.tags.author,'Invalid message',409)
      row.data=file.data
     }
    }
   }
   if(tags.type==='post'&&result.rows.some((r:Routed)=>r.copies)){
    const {store}=await drive(e,me)
    for(let i=0;i<result.rows.length;i+=5){
     const page=await Promise.all(result.rows.slice(i,i+5).map(async(r:Routed)=>{
      try{return await hydrate(r,store)}
      catch(err){
       if(!tags.nonce&&err instanceof Problem&&err.code===404)return {...r,tags:{...r.tags,gone:'1'},data:''}
       throw err
      }
     }))
     result.rows.splice(i,page.length,...page)
    }
   }
   if(tags.type==='post'&&!tags.nonce&&!result.next&&await archived(tags.room)){
    if(result.rows.length>=limit)return {...result,next:'old:'}
    const prior=await (await drive(e,'legacy')).store.list(tags,limit-result.rows.length,isOld?cursor!.slice(4)||undefined:undefined)
    result.rows.push(...prior.rows)
    result.next=prior.next?'old:'+prior.next:undefined
   }
   return result
  },
  async read(id){
   const r=await index('read',{id})
   if(r)return r
   check(okFile(id))
   const old=await (await drive(e,'legacy')).store.read(id)
   check(old.tags.type==='post'&&await archived(old.tags.room),'Unavailable',404)
   return old
  },
  async create(tags,data,blob){
   if(tags.type==='post'){
    const room=await local(tags.room)
    check(room.tags.type==='room'&&tags.author===me,'Invalid room',403)
    const people:string[]=JSON.parse(room.data).people
    check(people.includes(me)&&people.length<=8&&people.every(id=>/^[a-f0-9]{24}$/.test(id)&&room.tags['u'+id]==='1'),'Invalid membership',403)
    const targets=await Promise.all(people.map(async uid=>{
     try{
      const {store,token}=await drive(e,uid)
      const {percent,rules,free}=await storageInfo(e,uid,token)
      const media=kind==='video'||kind==='photo'||kind==='voice'?kind:'unknown'
      enforce(percent,rules,blob?media:'text',data.length+(blob?.size||0),free)
      return {uid,store}
     }catch(err){
      if(uid===me)throw err
      throw new Problem('A participant needs to reconnect Drive or free space. Retry later.',409)
     }
    }))
    // Reuse an unindexed copy after an interrupted fan-out.
    const saved=await Promise.all(targets.map(async({uid,store})=>{
     const prior=(await store.list(tags,1)).rows[0]
     if(prior)check(prior.data===data,'Retry with the original message',409)
     const row=prior||await store.create(tags,data,blob)
     return {uid,row}
    }))
    const source=saved.find(x=>x.uid===me)!.row
    const copies=Object.fromEntries(saved.map(x=>[x.uid,x.row.id]))
    const record=await index('create',{id:source.id,at:source.at,modified:source.modified,tags,copies,data:''})
    return hydrate(record,targets.find(x=>x.uid===me)!.store)
   }
   return index('create',{id:crypto.randomUUID(),at:Date.now(),modified:Date.now(),tags,data})
  },
  async patch(id,tags,data,blob){
   const r=await index('read',{id})
   if(!r)throw new Problem('Archived messages are read-only',409)
   if(r.tags.type==='post'){
    check(r.tags.author===me,'Sender only',403)
    if(r.copies){
     const targets=await Promise.all(Object.keys(r.copies).map(async uid=>({uid,store:(await drive(e,uid)).store})))
     await Promise.all(targets.map(async({uid,store})=>{
      try{await store.patch(r.copies[uid],tags,data,blob)}
      catch(err){if(!(tags.gone==='1'&&err instanceof Problem&&err.code===404))throw err}
     }))
     const updated=await index('patch',{id,tags,data:''})
     return {...updated,data:data??''}
    }
    await (await drive(e,me)).store.patch(id,tags,data,blob)
    if(tags.edited==='1'){
     const edited=await index('patch',{id,tags:{...tags,driveEdit:'1'},data:''})
     return {...edited,data:data??''}
    }
   }
   return index('patch',{id,tags,data})
  },
  async binary(id){
   const r=await index('read',{id})
   if(r?.copies){
    const {store}=await drive(e,me)
    const own=await hydrate(r,store)
    check(own.tags.gone!=='1','Unavailable',404)
    return store.binary(r.copies[me])
   }
   const store=(await drive(e,r?r.tags.author:'legacy')).store
   const file=await store.read(id)
   check(file.tags.type==='post'&&file.tags.gone!=='1','Unavailable',404)
   return store.binary(id)
  }
 }
}
