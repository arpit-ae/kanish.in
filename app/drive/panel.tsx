"use client"
import {useEffect,useState} from 'react'
import {rpc} from '../../lib/rubaru/client'
const labels=['Notice','Warning','Critical alert','Pause video','Pause all media','Text only','Queue all messages']
export default function MyDrive(){
 const [info,S]=useState<any>(),[err,E]=useState(''),[busy,B]=useState(false),[notice,N]=useState('')
 async function load(values?:number[]){
  B(true);E('');N('')
  try{
   S(await rpc({op:'myDrive',values}))
   if(values)N('Saved your limits.')
   window.dispatchEvent(new Event('rubaru-space'))
  }catch(e){E(e instanceof Error?e.message:'Please retry')}finally{B(false)}
 }
 useEffect(()=>{void load()},[])
 const p=info?.percent
 return <section className="stack"><strong>My Google Drive</strong>
 {err&&<p role="alert">{err}</p>}
 {info&&<><span>{info.email}</span>{p!=null&&<><progress value={p} max={100}/><small>{p.toFixed(1)}% used across this Google account</small></>}
 <details><summary>My storage limits</summary>
 <form className="stack" key={info.rules.join()} onSubmit={e=>{e.preventDefault();void load(new FormData(e.currentTarget).getAll('level').map(Number))}}>
 <small>Set increasing percentages. Alerts appear in your inbox. Saved drafts retry when there is space.</small>
 {labels.map((l,i)=><label key={l} className="rule">{l}<input type="number" name="level" required min="1" max="100" defaultValue={info.rules[i]}/>%</label>)}
 <button className="primary" disabled={busy}>Save limits</button></form></details></>}
 <small>{notice}</small><button className="pale" disabled={busy} onClick={()=>load()}>Refresh usage</button>
 <a className="pale" href="/rubaru/google">Reconnect Google</a></section>
}
