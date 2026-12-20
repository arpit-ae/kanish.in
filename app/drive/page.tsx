"use client"
import {useEffect,useState} from 'react'
import {rpc} from '../../lib/rubaru/client'
import {Exit} from '../login'
type Entry={uid:string;email:string;display:string;name:string;joined:number;login:number}
export default function Users(){
 const [note,Note]=useState('')
 const [list,L]=useState<Entry[]>([]),[total,T]=useState(0),[loading,B]=useState(true),[q,Q]=useState(''),[err,E]=useState('')
 async function load(){
  B(true);E('');Note('')
  try{
   let after='',out:Entry[]=[]
   do{
    const page=await rpc({op:'directory',after})
    out.push(...page.rows);after=page.next;T(page.total)
   }while(after)
   const known=new Set(out.map(u=>u.uid))
   try{
    let page
    do{
     const data=await rpc({op:'legacyUsers',page})
     for(const u of data.rows){
      if(!known.has(u.uid)){known.add(u.uid);out.push({...u,display:'',email:'Earlier profile · Google login pending',login:0})}
     }
     page=data.next
    }while(page)
   }catch{Note('Earlier profiles are temporarily unavailable.')}
   T(out.length)
   L(out.sort((a,b)=>b.login-a.login))
  }catch(e){E(e instanceof Error?e.message:'Please retry.')}finally{B(false)}
 }
 useEffect(()=>{void load()},[])
 const shown=list.filter(u=>[u.email,u.name,u.display,u.uid].join(' ').toLowerCase().includes(q.toLowerCase().trim()))
 return <main className="drivePage"><div className="driveCard">
 <header><strong><img width="34" alt="" src="/rubaru/favicon.svg"/> Rubaru</strong><a href="/rubaru/">Chats</a></header>
 <section className="storage"><div className="storageHead"><div><small>OWNER DASHBOARD</small><h1>Users · {total}</h1></div><button className="pale" disabled={loading} onClick={load}>Refresh</button></div>
 <p>Earlier profiles show their Chat ID and name until their first Google sign-in.</p>
 <input type="search" placeholder="Search by name, email or Chat ID" value={q} onChange={e=>Q(e.target.value)}/>
 {note&&<small>{note}</small>}{err&&<p role="alert">{err}</p>}
 {loading?<p>Loading accounts…</p>:!shown.length?<p>No matching users.</p>:shown.map(u=><article className="driveRow" key={u.uid}>
 <strong>{u.name||u.display||'New user'}</strong><span>{u.email}</span>
 <small>Chat ID · {u.uid}</small><small>Joined · {new Date(u.joined).toLocaleString('en-IN')}<br/>Last login · {u.login?new Date(u.login).toLocaleString('en-IN'):'—'}</small>
 </article>)}</section><Exit/></div></main>
}
