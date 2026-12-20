import {check,Problem} from '../lib/rubaru/model.ts'
import type {Environment} from './chat.ts'
import {google} from './drive.ts'
export const defaults=[70,80,90,95,98,99,100]
export function validate(values:number[]){
 check(Array.isArray(values)&&values.length===7&&values.every((v,i)=>Number.isInteger(v)&&v>0&&v<=100&&(!i||v>values[i-1])),'Use seven increasing percentages between 1 and 100.')
}
export function enforce(p:number|null,r:number[],kind:string,bytes:number,free:number|null){
 if(free!==null&&free<bytes)throw new Problem('Not enough space in your Google Drive.',507)
 if(p===null)return
 if(p>=r[6])throw new Problem('Storage limit reached. Waiting for space.',507)
 if(kind!=='text'&&(p>=r[5]||p>=r[4]||((kind==='video'||kind==='unknown')&&p>=r[3])))throw new Problem('Media paused by your Drive limits.',507)
}
const recent=new Map<string,{until:number;quota:any}>()
export async function storageInfo(e:Environment,me:string,token:string,force=false,values?:number[]){
 const key='limits/'+me
 if(values!==undefined){
  validate(values)
  await e.GRANTS!.put(key,JSON.stringify(values))
 }
 const record=await e.GRANTS!.get(key)
 const rules:number[]=record?JSON.parse(await record.text()):defaults
 let data=recent.get(me)
 if(force||!data||data.until<Date.now()){
  const info:any=await (await google(token,'https://www.googleapis.com/drive/v3/about?fields=storageQuota(limit,usage)')).json()
  data={until:Date.now()+60000,quota:info.storageQuota||{}}
  if(recent.size>=128)recent.clear()
  recent.set(me,data)
 }
 const q=data.quota,known=Number(q.limit)>0&&q.usage!=null
 return {rules,quota:q,percent:known?Number(q.usage)*100/Number(q.limit):null,free:known?Number(q.limit)-Number(q.usage):null}
}
