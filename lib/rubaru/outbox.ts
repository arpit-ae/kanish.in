export type Packet={room:string;id:string;at:number;box:string;file?:Blob;kind?:string}
let opened:Promise<IDBDatabase>|undefined
function open(){
 return opened??=new Promise<IDBDatabase>((resolve,reject)=>{
  const r=indexedDB.open("rubaru-outbox",1)
  r.onupgradeneeded=()=>r.result.createObjectStore("pending")
  r.onsuccess=()=>resolve(r.result)
  r.onerror=()=>reject(r.error)
 })
}
async function transaction<T>(write:boolean,fn:(s:IDBObjectStore)=>IDBRequest<T>){
 const db=await open()
 return new Promise<T>((resolve,reject)=>{
  const t=db.transaction("pending",write?"readwrite":"readonly")
  const result=fn(t.objectStore("pending"))
  t.oncomplete=()=>resolve(result.result)
  t.onabort=()=>reject(t.error)
 })
}
export const putPacket=(me:string,p:Packet)=>transaction(true,s=>s.put(p,[me,p.id]))
export const forget=(me:string,id:string)=>transaction(true,s=>s.delete([me,id]))
export const pendingFor=async(me:string):Promise<Packet[]>=>{
 const rows=await transaction(false,s=>s.getAll(IDBKeyRange.bound([me,""],[me,"\uffff"])))
 return rows.sort((a,b)=>a.at-b.at)
}
export async function once(me:string,id:string,send:()=>Promise<void>){
 const run=async()=>{
  if(await transaction(false,s=>s.count([me,id]))){
   await send()
   await forget(me,id)
  }
 }
 if(navigator.locks)await navigator.locks.request("rubaru:"+me+":"+id,run)
 else await run()
}
export async function retryOnline(send:()=>Promise<void>,signal:AbortSignal,waiting:(v:boolean)=>void){
 let delay=1200
 for(;;){
  signal.throwIfAborted()
  if(navigator.onLine!==false){
   try{waiting(false);await send();return}
   catch(e){
    const status=(e as {code?:number})?.code
    if(!(e instanceof TypeError||e instanceof SyntaxError||[408,429,500,502,503,504].includes(status||0)||!Boolean(navigator.onLine)))throw e
   }
  }
  waiting(true)
  await new Promise<void>(resolve=>{
   function resume(){
    clearTimeout(timer)
    window.removeEventListener("online",resume)
    signal.removeEventListener("abort",resume)
    resolve()
   }
   const timer=setTimeout(resume,delay)
   window.addEventListener("online",resume)
   signal.addEventListener("abort",resume)
  })
  delay=Math.min(30000,delay*2)
 }
}
