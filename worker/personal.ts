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
    const {store,token}=await drive(e,me)
    const {percent,rules,free}=await storageInfo(e,me,token)
    enforce(percent,rules,blob?(['video','photo','voice'].includes(kind||'')?kind!:'unknown'):'text',data.length+(blob?.size||0),free)
    const saved=await store.create(tags,data,blob)
    return index('create',{...saved,tags,data})
   }
   return index('create',{id:crypto.randomUUID(),at:Date.now(),modified:Date.now(),tags,data})
  },
  async patch(id,tags,data,blob){
   const r=await index('read',{id})
   if(!r)throw new Problem('Archived messages are read-only',409)
   if(r.tags.type==='post'){
    check(r.tags.author===me,'Sender only',403)
    await (await drive(e,me)).store.patch(id,tags,data,blob)
   }
   return index('patch',{id,tags,data})
  },
  async binary(id){
   const r=await index('read',{id})
   const store=(await drive(e,r?r.tags.author:'legacy')).store
   const file=await store.read(id)
   check(file.tags.type==='post'&&file.tags.gone!=='1','Unavailable',404)
   return store.binary(id)
  }
 }
}
