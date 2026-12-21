"use client"
import {useEffect,useState} from 'react'
import Inbox from './inbox'
import Users from './drive/page'
type State={signed:boolean;owner:boolean}
async function session(exit=false){
 const r=await fetch('/rubaru/session'+(exit?'?logout':''),{method:'POST',cache:'no-store'})
 if(!r.ok)throw Error('Session check failed. Reload to try again.')
 return await r.json() as State
}
export function Exit(){
 return <button onClick={async()=>{await session(true);location.replace('/rubaru/')}}>Sign out</button>
}
const reasons:Record<string,string>={
 configuration:'Google sign-in is unavailable. Please contact the app owner.',
 cancelled:'Sign-in was cancelled or expired. Please try again.',
 account:'Google could not confirm this account. Try again with a verified Google account.',
 drive:'Allow Drive access to connect your private Rubaru folder. If you already use Rubaru, restore the original folder and try again.',
 sync:'Your existing account could not be loaded. Please retry. Your previous messages were not removed.'
}
export default function Login(){
 const [state,S]=useState<State>(),[error,E]=useState('')
 useEffect(()=>{
  const reason=new URLSearchParams(location.search).get('login')
  if(reason&&Object.hasOwn(reasons,reason)){E(reasons[reason]);history.replaceState(null,'',location.pathname)}
  session().then(v=>S(v)).catch(x=>E(x.message))
 },[])
 if(state?.signed)return state.owner&&location.pathname==='/rubaru/owner'?<Users/>:<Inbox/>
 return <main className="launch entry"><section className="gate">
 <div className="brand"><img src="/rubaru/favicon.svg" width="44" alt=""/>Rubaru</div>
 <h1>Your chats, your Drive</h1>
 <p>Sign in once to connect your Google account and store your encrypted messages and attachments in a private Rubaru folder.</p>
 {error&&<p role="alert">{error}</p>}
 {state?<a className="googleButton" href="/rubaru/google"><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285f4" d="M22.6 12.2c0-.8 0-1.5-.2-2.2H12v4.2h6a5 5 0 0 1-2.2 3.3v2.8h3.6a10.7 10.7 0 0 0 3.2-8.1"/><path fill="#34a853" d="M12 23c3 0 5.5-1 7.4-2.7l-3.6-2.8A6.7 6.7 0 0 1 5.7 14H2v2.9A11 11 0 0 0 12 23"/><path fill="#fbbc05" d="M5.7 14a7 7 0 0 1 0-4V7.1H2a11 11 0 0 0 0 9.8z"/><path fill="#ea4335" d="M12 5.3c1.7 0 3.1.6 4.3 1.7l3.2-3.1A11 11 0 0 0 2 7.1L5.7 10A6.6 6.6 0 0 1 12 5.3"/></svg>Continue with Google</a>:<p>Checking session…</p>}
 <details><summary>Privacy and account access</summary><p>Rubaru can access Drive files it creates or you explicitly share with it. New encrypted messages and attachments are saved in the private Drive of each chat member, using their storage. Delivery requires space and Drive access for everyone. Cloudflare holds login and profile data, membership, delivery references and an encrypted key backup for device recovery. The server can decrypt this backup. Owners see account information in the directory. Earlier messages remain in their original storage.</p></details>
 </section></main>
}
