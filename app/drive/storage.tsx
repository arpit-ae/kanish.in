"use client"
import {useEffect,useState,useRef} from 'react'
import {HardDrive,Plus,RefreshCw,TriangleAlert,Search} from 'lucide-react'
import {rpc} from '../../lib/rubaru/client'
type Account={id:string;threshold:number;paused:boolean;error:boolean;stats?:{email:string;limit:number|null;used:number|null;drive:number|null;checked:number}}
function pct(a:Account){const s=a.stats;return s&&s.limit&&s.used!=null?100*s.used/s.limit:null}
function bytes(n:number|null|undefined){
 if(n==null)return '—'
 const i=Math.min(4,Math.floor(Math.log(Math.max(1,n))/Math.log(1024)))
 return (n/1024**i).toLocaleString('en-IN',{maximumFractionDigits:2})+' '+['B','KB','MB','GB','TB'][i]
}
function status(a:Account){
 if(a.paused)return 'Paused'
 if(a.error)return 'Check failed'
 if(!a.stats)return 'Not checked'
 const used=pct(a)
 if(used===null)return 'No limit reported'
 return used>=100?'Full':used>=a.threshold?'Near limit':'Healthy'
}
const alerting=(a:Account)=>['Near limit','Full','Check failed'].includes(status(a))
export default function Storage(){
 const [rows,setRows]=useState<Account[]>([]),[busy,setBusy]=useState('Loading accounts…'),[error,setError]=useState(''),[query,setQuery]=useState(''),[filter,setFilter]=useState('All'),[page,setPage]=useState(0)
 const running=useRef(false),stop=useRef(false)
 async function request(action:string,id?:string,percent?:number){
  const data=await rpc({op:'storage',action,id,percent})
  setRows(data.slots)
  return data.slots as Account[]
 }
 async function run(label:string,work:()=>Promise<void>){
  if(running.current)return
  running.current=true;setBusy(label);setError('')
  try{await work()}catch(e){setError(e instanceof Error?e.message:'Unable to load storage.')}
  finally{running.current=false;setBusy('')}
 }
 function load(){
  void run('Loading accounts…',async()=>{
   const accounts=await request('list')
   if(!accounts[0]?.stats||Date.now()-accounts[0].stats.checked>300000)await request('refresh','primary')
  })
 }
 useEffect(load,[])
 function link(id='new'){
  void run('Opening Google…',async()=>{
   const {url}=await rpc({op:'addStorage',id})
   location.assign(url)
  })
 }
 function change(a:Account,action:string,percent?:number){
  if(action==='remove'&&!confirm('Disconnect this account from Rubaru? Files will stay in Google Drive. You can also revoke Rubaru access in your Google Account.'))return
  void run('Updating…',async()=>{await request(action,a.id,percent)})
 }
 const active=rows.filter(a=>!a.paused)
 function refreshAll(){
  stop.current=false
  void run('Checking…',async()=>{
   for(const [i,a] of active.entries()){
    if(stop.current)break
    setBusy('Checking '+(i+1)+' of '+active.length)
    await request('refresh',a.id)
   }
  })
 }
 const accounts=rows.map((a,i)=>({...a,number:i+1})).filter(a=>
  (filter==='All'||(filter==='Alerts'?alerting(a):a.paused))&&
  (a.stats?.email+' Drive '+a.number+(a.number===1?' primary':'')).toLowerCase().includes(query.toLowerCase().trim()))
 const pages=Math.max(1,Math.ceil(accounts.length/8)),current=Math.min(page,pages-1)
 const main=rows[0]?.stats
 const free=main?.limit!=null&&main.used!=null?Math.max(0,main.limit-main.used):null
 return <section className="storage">
 <div className="storageHead"><div><small>GOOGLE DRIVE</small><h2>Storage accounts</h2></div>
 <button className="primary" disabled={!!busy||!rows.length||rows.length>=100} onClick={()=>link()}><Plus size={17}/> Add Drive</button></div>
 <div className="storageStats">
 <div><span>Linked accounts</span><b>{rows.length} / 100</b></div>
 <div><span>Primary free</span><b>{bytes(free)}</b></div>
 <div><span>Alerts</span><b>{rows.filter(alerting).length}</b></div>
 </div>
 <details><summary>How to add accounts and set limits</summary>
 <p lang="hi">Add Drive दबाएँ, दूसरा Google खाता चुनें और अनुमति दें। एक ही खाता दोबारा नहीं जुड़ता। दोनों owners को सभी जुड़े खातों की जानकारी दिखेगी।</p>
 <p lang="hi">100 खातों में आपकी मुख्य Drive शामिल है। चैट सिर्फ़ उसी में सेव होती है। बाकी खातों की जगह अलग है। Google Drive खोलकर उस खाते की फ़ाइलें मैनेज करें।</p>
 <p lang="hi">Used में Gmail, Photos और Drive का कुल इस्तेमाल शामिल है। Alert % से इस पेज पर चेतावनी मिलेगी। यह अपलोड नहीं रोकता। Pause से जाँच रुकती है। Disconnect से फ़ाइलें नहीं मिटतीं।</p>
 <p>Values are snapshots. Shared Workspace quotas can overlap. Google consent and API limits still apply. Use Refresh all to check active accounts in sequence.</p>
 </details>
 <div className="storageTools">
 <label><Search size={16}/><input type="search" placeholder="Search accounts" value={query} onChange={e=>{setQuery(e.target.value);setPage(0)}}/></label>
 <select aria-label="Filter accounts" value={filter} onChange={e=>{setFilter(e.target.value);setPage(0)}}>{['All','Alerts','Paused'].map(x=><option key={x}>{x}</option>)}</select>
 {busy.startsWith('Checking ')?<button onClick={()=>stop.current=true}>Stop</button>:<button disabled={!!busy||!active.length} onClick={refreshAll}><RefreshCw size={15}/> Refresh all</button>}
 </div>
 {busy&&<small role="status">{busy}</small>}
 {error&&<p role="alert">{error} <button onClick={load}>Retry</button></p>}
 {!busy&&!error&&!accounts.length&&<p>No matching accounts.</p>}
 {accounts.slice(current*8,current*8+8).map(a=>{
 const s=a.stats,value=pct(a),primary=a.number===1
 return <article key={a.id} className="driveRow">
 <div className="storageHead"><div className="driveName"><HardDrive size={21}/><div><small>{primary?'PRIMARY · CHAT STORAGE':'DRIVE '+String(a.number).padStart(2,'0')}</small><strong>{s?.email||'Google Drive'}</strong></div></div>
 <span className={'health '+(alerting(a)?'warn':a.paused?'off':'')}>{alerting(a)&&<TriangleAlert size={14}/>}{status(a)}</span></div>
 <div className="usage"><span>{bytes(s?.used)} used of {bytes(s?.limit)}</span><b>{value==null?'—':value.toFixed(1)+'%'}</b></div>
 <div className="driveBar"><div style={{width:Math.min(100,value||0)+'%',background:alerting(a)?'#d57625':'#7051dc'}}/></div>
 <small>Drive files {bytes(s?.drive)} · Free {bytes(s?.limit!=null&&s.used!=null?Math.max(0,s.limit-s.used):null)} · {s?'Last checked '+new Date(s.checked).toLocaleString('en-IN'):'No data'}</small>
 <div className="driveActions">
 <form key={a.threshold} onSubmit={e=>{e.preventDefault();change(a,'limit',Number(new FormData(e.currentTarget).get('percent')))}}><label>Alert <input name="percent" aria-label="Alert percentage" defaultValue={a.threshold} type="number" min="1" max="100" required/>%</label><button disabled={!!busy}>Set</button></form>
 <button disabled={!!busy||a.paused} onClick={()=>change(a,'refresh')}>Refresh</button>
 {s?.email&&<a target="_blank" rel="noreferrer" href={'https://drive.google.com/drive/u/?authuser='+encodeURIComponent(s.email)}>Open Drive ↗</a>}
 {!primary&&<>
 <button disabled={!!busy} onClick={()=>change(a,a.paused?'resume':'pause')}>{a.paused?'Resume':'Pause'}</button>
 <button disabled={!!busy} onClick={()=>link(a.id)}>Reconnect</button>
 <button disabled={!!busy} className="unlink" onClick={()=>change(a,'remove')}>Disconnect</button></>}
 </div></article>})}
 {pages>1&&<div className="storageHead"><button disabled={!current} onClick={()=>setPage(current-1)}>Previous</button><span>{current+1} / {pages}</span><button disabled={current+1>=pages} onClick={()=>setPage(current+1)}>Next</button></div>}
 </section>
}
