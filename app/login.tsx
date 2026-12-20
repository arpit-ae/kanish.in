"use client"
import {useEffect,useState,type ReactNode} from 'react'
type State={enabled:boolean;signed:boolean;owner:boolean}
async function call(data:object){
 const r=await fetch('/rubaru/email-auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),cache:'no-store'})
 const v:any=await r.json()
 if(!r.ok)throw Error(v.error)
 return v
}
export function Exit(){
 return <button onClick={async()=>{const v=await call({op:'logout'});location.replace('/rubaru/')}}>Sign out</button>
}
export default function Login({children,setup=false}:{children?:ReactNode;setup?:boolean}){
 const [state,S]=useState<State>(),[err,E]=useState(''),[busy,B]=useState(false),[challenge,C]=useState(''),[mail,M]=useState(''),[from,F]=useState(''),[key,K]=useState(''),[code,P]=useState(''),[seconds,T]=useState(0)
 useEffect(()=>{call({op:'state'}).then(S).catch(()=>E('Unable to check login. Reload this page.'))},[])
 useEffect(()=>{if(seconds>0){const t=setTimeout(()=>T(seconds-1),1000);return()=>clearTimeout(t)}},[seconds])
 if(!setup&&state?.signed)return <>{children}</>
 async function submit(verify:boolean){
  B(true);E('')
  try{
   if(verify){await call({op:'verify',challenge,code,mail});location.replace(setup?'/rubaru/':location.pathname);return}
   const result=await call({op:'send',mail,from,key:key.trim()})
   C(result.challenge);T(60);P('')
  }catch(e){E(e instanceof Error?e.message:'Please retry.')}finally{B(false)}
 }
 return <main className="launch"><form className="gate" onSubmit={e=>{e.preventDefault();if(!busy)void submit(!!challenge)}}>
 <img src="/rubaru/favicon.svg" width="48" alt="Rubaru"/>
 <h1>{setup?'Rubaru · Resend':challenge?'Check your email':'Sign in to Rubaru'}</h1>
 {!state?<p>Checking sign-in…</p>:setup&&state.enabled?<><p>Email login is enabled.</p><a href="/rubaru/">Open Rubaru</a></>:!state.enabled?<p>Email login is temporarily unavailable.</p>:setup&&!state.owner?<p>Only the owner can set up Resend.</p>:<>
 {challenge?<><p>Enter the six-digit code sent to {setup?'the owner email':mail}. It expires in five minutes.</p>
 <input autoFocus required autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} placeholder="6-digit code" aria-label="Email code" value={code} onChange={e=>P(e.target.value.replace(/\D/g,''))}/></>:setup?<><p lang="hi">पहले <a href="https://resend.com/domains" target="_blank" rel="noreferrer">Resend में डोमेन Verify</a> करें। उसी डोमेन की <a href="https://resend.com/api-keys" target="_blank" rel="noreferrer">Sending access API key</a> यहाँ डालें।</p>
 <input type="email" required placeholder="login@yourdomain.com" aria-label="Verified sender email" value={from} onChange={e=>F(e.target.value)}/>
 <input type="password" autoComplete="off" required placeholder="Resend key · re_…" aria-label="Resend API key" value={key} onChange={e=>K(e.target.value)}/>
 <p lang="hi">मालिक का कोड Verify करते ही सभी के लिए ईमेल लॉगिन चालू हो जाएगा। पुराने यूज़र्स इसी ब्राउज़र में पहले Rubaru खोल लें ताकि उनकी Chat ID जुड़ जाए।</p></>:<><p>We’ll email you a six-digit sign-in code.</p><input type="email" autoComplete="email" required placeholder="Email address" aria-label="Email address" value={mail} onChange={e=>M(e.target.value)}/></>}
 <button disabled={busy} className="primary">{busy?'Please wait…':challenge?setup?'Verify and enable email login':'Verify and sign in':setup?'Send owner verification code':'Send code'}</button>
 {challenge&&<><button type="button" disabled={busy||seconds>0} onClick={()=>submit(false)}>{seconds?'Resend in '+seconds+'s':'Resend code'}</button><button type="button" onClick={()=>{C('');P('');E('')}}>Go back</button></>}
 </>}
 {err&&<p role="alert">{err}</p>}
 {!setup&&<a href="/rubaru/demo">Try a local demo</a>}
 </form></main>
}
