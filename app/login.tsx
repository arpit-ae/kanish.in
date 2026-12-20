"use client"
import {useEffect,useState} from 'react'
import Inbox from './inbox'
import Drive from './drive/page'
type State={enabled:boolean;signed:boolean;owner:boolean}
async function call(data:object){
 const r=await fetch('/rubaru/email-auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),cache:'no-store'})
 const v=await r.json() as State & {error?:string;challenge:string}
 if(!r.ok)throw Error(v.error||'Please try again.')
 return v
}
export function Exit(){
 return <button onClick={async()=>{await call({op:'logout'});location.replace('/rubaru/')}}>Sign out</button>
}
export default function Login(){
 const [state,S]=useState<State>(),[err,E]=useState(''),[busy,B]=useState(false),[challenge,C]=useState(''),[mail,M]=useState(''),[code,P]=useState(''),[seconds,T]=useState(0)
 useEffect(()=>{call({op:'state'}).then(v=>{
  if(location.pathname==='/rubaru/owner'&&!v.owner)location.replace('/rubaru/')
  else S(v)
 }).catch(()=>E('Could not check login. Please reload.'))},[])
 useEffect(()=>{if(seconds>0){const t=setTimeout(()=>T(seconds-1),1000);return()=>clearTimeout(t)}},[seconds])
 if(state?.signed)return state.owner&&location.pathname==='/rubaru/owner'?<Drive/>:<Inbox/>
 async function submit(verify:boolean){
  B(true);E('')
  try{
   if(verify){const v=await call({op:'verify',challenge,code,mail});location.replace(v.owner?'/rubaru/owner':'/rubaru/');return}
   const result=await call({op:'send',mail})
   C(result.challenge);T(60);P('')
  }catch(e){E(e instanceof Error?e.message:'Please retry.')}finally{B(false)}
 }
 return <main className="launch entry"><form className="gate" onSubmit={e=>{e.preventDefault();if(!busy)void submit(!!challenge)}}>
 <div className="brand"><img src="/rubaru/favicon.svg" width="42" alt=""/>Rubaru</div>
 <h1>{challenge?'Check your Gmail':'Sign in with Gmail'}</h1>
 {!state?<p>{err?'':'Checking sign-in…'}</p>:!state.enabled?<p>Login is temporarily unavailable.</p>:<>
 {challenge?<><p>Enter the six-digit code sent to <b>{mail}</b>. It expires in five minutes.</p>
 <input autoFocus required autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} placeholder="6-digit code" aria-label="Gmail code" value={code} onChange={e=>P(e.target.value.replace(/\D/g,''))}/></>:<>
 <label htmlFor="gmail">Gmail address</label>
 <input id="gmail" type="email" autoComplete="email" required placeholder="you@gmail.com" value={mail} onChange={e=>M(e.target.value)}/>
 <p>We’ll send a six-digit sign-in code to your Gmail.</p></>}
 <button disabled={busy} className="primary">{busy?'Please wait…':challenge?'Verify and sign in':'Send code'}</button>
 {challenge&&<div className="row"><button type="button" disabled={busy||seconds>0} onClick={()=>submit(false)}>{seconds?'Resend in '+seconds+'s':'Resend code'}</button><button type="button" disabled={busy} onClick={()=>{C('');P('');E('')}}>Change Gmail</button></div>}
 <small>By signing in, you agree to encrypted key backup for chat recovery on new devices. Rubaru’s server can decrypt this backup.</small>
 </>}
 {err&&<p role="alert">{err}</p>}
 </form></main>
}
